from __future__ import annotations

import asyncio
import io
import logging
from dataclasses import dataclass

import httpx
import numpy as np
import pydicom
import SimpleITK as sitk

from .config import dicom_web_credentials, wado_concurrency

logger = logging.getLogger(__name__)

# A slice may be this far off the evenly spaced grid, in slice distances. Wide
# enough for positions rounded to 0.1 mm, too narrow for a missing slice.
_GRID_TOLERANCE = 0.2
# How far the stack may lean away from the slice normal (gantry tilt).
_MAX_TILT_DEGREES = 1.0


class VolumeGeometryError(ValueError):
    """The slices do not form a regular volume, so sizes and shapes would be wrong."""


@dataclass
class LoadedVolume:
    image: sitk.Image
    modality: str
    instance_count: int
    # The original DICOM datasets, sorted in slice order. Kept around so the
    # DICOM-SEG writer can reference SOP Instance UIDs in PerFrameFunctional-
    # GroupsSequence without re-fetching them.
    source_datasets: list[pydicom.Dataset] | None = None
    # Why `image` cannot be measured or shown in 3D; None if it can. Reading the
    # slices one by one is still fine then.
    geometry_error: str | None = None

    def require_geometry(self) -> None:
        if self.geometry_error:
            raise VolumeGeometryError(self.geometry_error)


def _instance_url(base_url: str, study_uid: str, series_uid: str, instance_uid: str) -> str:
    return f"{base_url}/studies/{study_uid}/series/{series_uid}/instances/{instance_uid}"


async def _list_instances(
    client: httpx.AsyncClient, base_url: str, study_uid: str, series_uid: str
) -> list[dict]:
    qido = f"{base_url}/studies/{study_uid}/series/{series_uid}/instances"
    resp = await client.get(qido, headers={"Accept": "application/dicom+json"})
    resp.raise_for_status()
    return resp.json() or []


async def _fetch_instance(
    client: httpx.AsyncClient, base_url: str, study_uid: str, series_uid: str, instance_uid: str
) -> pydicom.Dataset:
    url = _instance_url(base_url, study_uid, series_uid, instance_uid)
    resp = await client.get(url, headers={"Accept": "application/dicom; transfer-syntax=*"})
    resp.raise_for_status()
    body = resp.content
    # WADO-RS returns multipart/related with a single DICOM part.
    boundary = _extract_boundary(resp.headers.get("content-type", ""))
    raw = _strip_multipart(body, boundary) if boundary else body
    return pydicom.dcmread(io.BytesIO(raw), force=True)


def _extract_boundary(content_type: str) -> str | None:
    for token in content_type.split(";"):
        token = token.strip()
        if token.lower().startswith("boundary="):
            value = token.split("=", 1)[1].strip()
            return value.strip('"')
    return None


def _strip_multipart(body: bytes, boundary: str) -> bytes:
    delim = ("--" + boundary).encode()
    parts = body.split(delim)
    for part in parts:
        marker = part.find(b"\r\n\r\n")
        if marker == -1:
            continue
        payload = part[marker + 4 :]
        # Only the CRLF before the next boundary: pixels may end in the same bytes.
        return payload.removesuffix(b"\r\n")
    return body


def _instance_uid(entry: dict) -> str | None:
    value = entry.get("00080018", {}).get("Value")
    if isinstance(value, list) and value:
        return str(value[0])
    return None


async def fetch_series_volume(base_url: str, study_uid: str, series_uid: str) -> LoadedVolume:
    user, pw = dicom_web_credentials()
    auth = httpx.BasicAuth(user, pw) if user and pw else None
    timeout = httpx.Timeout(60.0, connect=15.0)
    sem = asyncio.Semaphore(wado_concurrency())

    async with httpx.AsyncClient(auth=auth, timeout=timeout) as client:
        entries = await _list_instances(client, base_url, study_uid, series_uid)
        uids = [uid for uid in (_instance_uid(e) for e in entries) if uid]
        if not uids:
            raise RuntimeError(f"No instances found for series {series_uid} at {base_url}")

        async def _bound(uid: str) -> pydicom.Dataset:
            async with sem:
                return await _fetch_instance(client, base_url, study_uid, series_uid, uid)

        datasets = await asyncio.gather(*[_bound(uid) for uid in uids])

    image, sorted_datasets, geometry_error = _datasets_to_sitk(datasets)
    modality = str(getattr(sorted_datasets[0], "Modality", "")).upper() or "UNKNOWN"
    return LoadedVolume(
        image=image,
        modality=modality,
        instance_count=len(sorted_datasets),
        source_datasets=sorted_datasets,
        geometry_error=geometry_error,
    )


def _datasets_to_sitk(
    datasets: list[pydicom.Dataset],
) -> tuple[sitk.Image, list[pydicom.Dataset], str | None]:
    """Stack the slices; the last value says why the stack is not a true volume."""
    sorted_ds = _sort_slices(datasets)
    first = sorted_ds[0]
    try:
        spacing_z = _regular_spacing(sorted_ds)
        geometry_error = None
    except VolumeGeometryError as exc:
        spacing_z = _positive_number(getattr(first, "SliceThickness", None)) or 1.0
        geometry_error = str(exc)

    rows = int(first.Rows)
    cols = int(first.Columns)
    slope = float(getattr(first, "RescaleSlope", 1.0) or 1.0)
    intercept = float(getattr(first, "RescaleIntercept", 0.0) or 0.0)

    pixel_spacing = _vector(first, "PixelSpacing", 2)
    if pixel_spacing is None or not (pixel_spacing > 0).all():
        pixel_spacing = np.ones(2)
    origin = _vector(first, "ImagePositionPatient", 3)
    axes = _slice_axes(first)
    direction = np.eye(3) if axes is None else np.column_stack(axes)

    volume = np.zeros((len(sorted_ds), rows, cols), dtype=np.float32)
    for idx, ds in enumerate(sorted_ds):
        arr = ds.pixel_array.astype(np.float32)
        slope_i = float(getattr(ds, "RescaleSlope", slope) or slope)
        intercept_i = float(getattr(ds, "RescaleIntercept", intercept) or intercept)
        volume[idx] = arr * slope_i + intercept_i

    image = sitk.GetImageFromArray(volume)
    image.SetSpacing((float(pixel_spacing[1]), float(pixel_spacing[0]), spacing_z))
    image.SetOrigin((0.0, 0.0, 0.0) if origin is None else origin.tolist())
    image.SetDirection(direction.flatten().tolist())
    return image, sorted_ds, geometry_error


def _positive_number(value: object) -> float | None:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if np.isfinite(number) and number > 0 else None


def _vector(ds: pydicom.Dataset, name: str, length: int) -> np.ndarray | None:
    try:
        values = np.array([float(v) for v in getattr(ds, name, None) or []])
    except (TypeError, ValueError):
        return None
    return values if len(values) == length and np.isfinite(values).all() else None


def _slice_axes(ds: pydicom.Dataset) -> tuple[np.ndarray, np.ndarray, np.ndarray] | None:
    """Unit vectors along the rows, the columns and the slice normal."""
    orientation = _vector(ds, "ImageOrientationPatient", 6)
    if orientation is None:
        return None
    row, column = orientation[:3], orientation[3:]
    normal = np.cross(row, column)
    # Perpendicular unit vectors span an area of 1.
    if abs(np.linalg.norm(normal) - 1.0) > 1e-2:
        return None
    normal /= np.linalg.norm(normal)
    # DICOM rounds the cosines; ITK wants them exactly perpendicular.
    row = row / np.linalg.norm(row)
    return row, np.cross(normal, row), normal


def _sort_slices(datasets: list[pydicom.Dataset]) -> list[pydicom.Dataset]:
    """Order along the slice normal, or by instance number without positions.

    Not by z: that is the same for every slice of a coronal or sagittal series.
    """

    def instance(ds: pydicom.Dataset) -> int:
        return int(getattr(ds, "InstanceNumber", 0) or 0)

    axes = next((a for a in map(_slice_axes, datasets) if a is not None), None)
    positions = [_vector(ds, "ImagePositionPatient", 3) for ds in datasets]
    if axes is None or any(p is None for p in positions):
        return sorted(datasets, key=instance)
    offsets = [round(float(p @ axes[2]), 3) for p in positions]
    order = sorted(range(len(datasets)), key=lambda i: (offsets[i], instance(datasets[i])))
    return [datasets[i] for i in order]


def _regular_spacing(datasets: list[pydicom.Dataset]) -> float:
    """Distance between neighbouring slices.

    Raises ``VolumeGeometryError`` unless they are parallel, evenly spaced and
    directly above one another. One distance for the whole stack is only true
    then, and every volume in ml depends on it.
    """
    first = datasets[0]
    if any(int(getattr(ds, "NumberOfFrames", 1) or 1) > 1 for ds in datasets):
        raise VolumeGeometryError("Multi-frame images are not supported.")

    axes = _slice_axes(first)
    orientations = [_vector(ds, "ImageOrientationPatient", 6) for ds in datasets]
    positions = [_vector(ds, "ImagePositionPatient", 3) for ds in datasets]
    spacings = [_vector(ds, "PixelSpacing", 2) for ds in datasets]
    if (
        axes is None
        or any(v is None for v in (*orientations, *positions, *spacings))
        or not (np.array(spacings) > 0).all()
    ):
        raise VolumeGeometryError("Position, orientation or pixel spacing is missing or invalid.")
    if not (
        np.allclose(orientations, orientations[0], rtol=0, atol=1e-3)
        and np.allclose(spacings, spacings[0], rtol=0, atol=1e-3)
        and len({(ds.Rows, ds.Columns) for ds in datasets}) == 1
    ):
        raise VolumeGeometryError(
            "The series mixes images of different orientation, size or pixel spacing."
        )

    if len(datasets) == 1:
        thickness = _positive_number(getattr(first, "SliceThickness", None))
        if thickness is None:
            raise VolumeGeometryError("The series has one image and no slice thickness.")
        return thickness

    offsets = np.array(positions) @ axes[2]
    steps = np.diff(offsets)
    typical = float(np.median(steps))
    if steps.min() < 1e-2:
        raise VolumeGeometryError("The series has several images at the same position.")
    if steps.max() > 1.5 * typical:
        raise VolumeGeometryError(
            f"Slices are missing: they are {typical:.2f} mm apart, with a gap of "
            f"{steps.max():.2f} mm."
        )
    # Over the whole stack, so that rounded positions do not add up.
    spacing = float(offsets[-1] - offsets[0]) / len(steps)
    grid = offsets[0] + spacing * np.arange(len(offsets))
    if np.abs(offsets - grid).max() > _GRID_TOLERANCE * spacing:
        raise VolumeGeometryError(
            f"Slices are unevenly spaced ({steps.min():.2f} to {steps.max():.2f} mm)."
        )

    extent = np.array(positions[-1]) - np.array(positions[0])
    lean = float(np.linalg.norm(np.cross(extent, axes[2])))
    tilt = float(np.degrees(np.arctan2(lean, offsets[-1] - offsets[0])))
    if tilt > _MAX_TILT_DEGREES:
        raise VolumeGeometryError(f"The slices were acquired at a tilt of {tilt:.0f} degrees.")
    return spacing
