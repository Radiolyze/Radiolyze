"""The volume built from a DICOM series: slice order, spacing, orientation.

Every volume in ml and every 3D shape rests on it, so a series that is not an
evenly spaced stack has to be refused instead of measured.
"""

from __future__ import annotations

import io

import numpy as np
import pydicom
import pytest
import SimpleITK as sitk
from pydicom.dataset import Dataset, FileMetaDataset
from pydicom.uid import CTImageStorage, ExplicitVRLittleEndian, generate_uid

from app import dicom_loader
from app.dicom_loader import LoadedVolume, VolumeGeometryError, _datasets_to_sitk

AXIAL = [1, 0, 0, 0, 1, 0]
CORONAL = [1, 0, 0, 0, 0, -1]
SAGITTAL = [0, 1, 0, 0, 0, -1]
# Seen from the head: the slice normal points to the feet.
AXIAL_FROM_ABOVE = [-1, 0, 0, 0, 1, 0]
OBLIQUE = [0.8, 0.6, 0, 0, 0, -1]

CENTER = np.array([12.0, -30.0, 250.0])
SIZE = 24
PIXEL = 1.5


def _normal(orientation: list[float]) -> np.ndarray:
    return np.cross(orientation[:3], orientation[3:])


def _slice(orientation: list[float], offset: float, *, instance: int = 1, shift=0.0) -> Dataset:
    """One slice through a ball of 12 mm radius around CENTER.

    `offset` is the distance from CENTER along the slice normal, `shift` moves
    the slice within its plane.
    """
    row, column = np.array(orientation[:3], float), np.array(orientation[3:], float)
    corner = (SIZE - 1) / 2 * PIXEL
    position = CENTER + offset * _normal(orientation) + (shift - corner) * row - corner * column
    r, c = np.indices((SIZE, SIZE))
    points = position + (c[..., None] * row + r[..., None] * column) * PIXEL
    inside = np.linalg.norm(points - CENTER, axis=-1) <= 12.0

    ds = Dataset()
    ds.file_meta = FileMetaDataset()
    ds.file_meta.TransferSyntaxUID = ExplicitVRLittleEndian
    ds.file_meta.MediaStorageSOPClassUID = ds.SOPClassUID = CTImageStorage
    ds.file_meta.MediaStorageSOPInstanceUID = ds.SOPInstanceUID = generate_uid()
    ds.Modality = "CT"
    ds.InstanceNumber = instance
    ds.Rows = ds.Columns = SIZE
    ds.PixelSpacing = [PIXEL, PIXEL]
    ds.SliceThickness = 5.0
    ds.ImageOrientationPatient = [float(v) for v in orientation]
    ds.ImagePositionPatient = [round(float(v), 4) for v in position]
    ds.SamplesPerPixel = 1
    ds.PhotometricInterpretation = "MONOCHROME2"
    ds.BitsAllocated = ds.BitsStored = 16
    ds.HighBit = 15
    ds.PixelRepresentation = 1
    ds.PixelData = (inside.astype(np.int16) * 1000).tobytes()
    return ds


def _series(orientation: list[float], offsets) -> list[Dataset]:
    return [_slice(orientation, float(o), instance=i + 1) for i, o in enumerate(offsets)]


EVEN = np.arange(-16, 17, 2.0)


@pytest.mark.parametrize(
    "orientation", [AXIAL, CORONAL, SAGITTAL, AXIAL_FROM_ABOVE, OBLIQUE], ids=str
)
def test_measures_and_places_a_ball_in_every_orientation(orientation) -> None:
    datasets = _series(orientation, EVEN)
    np.random.default_rng(1).shuffle(datasets)

    image, ordered, error = _datasets_to_sitk(datasets)

    assert error is None
    assert image.GetSpacing() == pytest.approx((PIXEL, PIXEL, 2.0))
    ball = np.argwhere(sitk.GetArrayFromImage(image) > 500)
    volume_ml = len(ball) * np.prod(image.GetSpacing()) / 1000
    assert volume_ml == pytest.approx(4 / 3 * np.pi * 1.2**3, rel=0.05)
    points = [image.TransformIndexToPhysicalPoint([int(v) for v in zyx[::-1]]) for zyx in ball]
    assert np.mean(points, axis=0) == pytest.approx(CENTER, abs=0.2)
    # The DICOM SEG writer pairs image slices with datasets by index.
    for k, ds in enumerate(ordered):
        assert image.TransformIndexToPhysicalPoint((0, 0, k)) == pytest.approx(
            list(ds.ImagePositionPatient), abs=1e-3
        )


def test_accepts_positions_rounded_to_a_tenth_of_a_millimetre() -> None:
    offsets = np.arange(200) * 0.625
    datasets = _series(AXIAL, offsets)
    for ds in datasets:
        ds.ImagePositionPatient[2] = round(float(ds.ImagePositionPatient[2]), 1)

    image, _, error = _datasets_to_sitk(datasets)

    assert error is None
    assert image.GetSpacing()[2] == pytest.approx(0.625, abs=1e-3)


@pytest.mark.parametrize("missing", [1, 8, 15])
def test_refuses_a_series_with_a_missing_slice(missing) -> None:
    _, _, error = _datasets_to_sitk(_series(AXIAL, np.delete(EVEN, missing)))
    assert error is not None and "missing" in error and "4.00 mm" in error


def test_refuses_two_spacings_in_one_series() -> None:
    offsets = np.concatenate([np.arange(20) * 1.0, 20 + np.arange(20) * 1.3])
    _, _, error = _datasets_to_sitk(_series(AXIAL, offsets))
    assert error is not None and "unevenly" in error


def test_refuses_two_images_at_one_position() -> None:
    _, _, error = _datasets_to_sitk(_series(AXIAL, [*EVEN, 0.0]))
    assert error is not None and "same position" in error


def test_refuses_an_image_of_another_orientation() -> None:
    _, _, error = _datasets_to_sitk([*_series(AXIAL, EVEN), _slice(CORONAL, 0.0)])
    assert error is not None and "mixes" in error


def test_refuses_a_tilted_gantry() -> None:
    tilted = [_slice(AXIAL, float(o), shift=float(o) * np.tan(np.radians(15))) for o in EVEN]
    _, _, error = _datasets_to_sitk(tilted)
    assert error is not None and "15 degrees" in error


@pytest.mark.parametrize("tag", ["ImagePositionPatient", "ImageOrientationPatient", "PixelSpacing"])
def test_refuses_missing_geometry_but_keeps_the_images(tag) -> None:
    datasets = _series(AXIAL, EVEN)
    del datasets[3][tag]
    image, ordered, error = _datasets_to_sitk(datasets)
    assert error is not None and "missing" in error
    assert image.GetSize()[2] == len(ordered) == len(EVEN)


def test_a_single_image_needs_a_slice_thickness() -> None:
    image, _, error = _datasets_to_sitk([_slice(AXIAL, 0.0)])
    assert error is None
    assert image.GetSpacing()[2] == 5.0

    without = _slice(AXIAL, 0.0)
    del without.SliceThickness
    assert "thickness" in (_datasets_to_sitk([without])[2] or "")


def test_require_geometry() -> None:
    image = sitk.Image(2, 2, 2, sitk.sitkFloat32)
    LoadedVolume(image=image, modality="CT", instance_count=2).require_geometry()
    with pytest.raises(VolumeGeometryError, match="gap"):
        LoadedVolume(
            image=image, modality="CT", instance_count=2, geometry_error="gap"
        ).require_geometry()


@pytest.mark.parametrize("last", [0x0A, 0x0D, 0x2D])
def test_multipart_keeps_pixels_that_look_like_a_line_break(last) -> None:
    ds = _slice(AXIAL, 0.0)
    ds.PixelData = ds.PixelData[:-1] + bytes([last])
    buffer = io.BytesIO()
    pydicom.dcmwrite(buffer, ds, enforce_file_format=True)
    body = (
        b"--abc\r\nContent-Type: application/dicom\r\n\r\n" + buffer.getvalue() + b"\r\n--abc--\r\n"
    )
    assert dicom_loader._strip_multipart(body, "abc") == buffer.getvalue()
