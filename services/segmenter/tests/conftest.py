"""A small PACS, and a stand-in for TotalSegmentator.

Segmentations run in processes of their own, where nothing can be patched. So
the tests give them something real to talk to.
"""

from __future__ import annotations

import io
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient
from pydicom.dataset import Dataset, FileMetaDataset
from pydicom.uid import CTImageStorage, ExplicitVRLittleEndian, generate_uid

SHAPE = (24, 32, 32)
CENTER = (12, 16, 16)
SPACING = (1.5, 0.7, 0.7)
ORIGIN = (10.0, -5.0, 100.0)


def ball(center=CENTER, radius: int = 6) -> np.ndarray:
    distance = sum((axis - c) ** 2 for axis, c in zip(np.indices(SHAPE), center, strict=True))
    return distance <= radius**2


def ct_series(modality: str = "CT") -> list[Dataset]:
    """A ball of bone in air."""
    voxels = np.where(ball(), 800, -500).astype(np.int16)
    study, series = generate_uid(), generate_uid()
    slices = []
    for index, pixels in enumerate(voxels):
        ds = Dataset()
        ds.file_meta = FileMetaDataset()
        ds.file_meta.TransferSyntaxUID = ExplicitVRLittleEndian
        ds.file_meta.MediaStorageSOPClassUID = ds.SOPClassUID = CTImageStorage
        ds.file_meta.MediaStorageSOPInstanceUID = ds.SOPInstanceUID = generate_uid()
        ds.StudyInstanceUID, ds.SeriesInstanceUID = study, series
        ds.Modality = modality
        ds.InstanceNumber = index + 1
        ds.Rows, ds.Columns = pixels.shape
        ds.PixelSpacing = [SPACING[1], SPACING[2]]
        ds.SliceThickness = SPACING[0]
        ds.ImageOrientationPatient = [1.0, 0.0, 0.0, 0.0, 1.0, 0.0]
        ds.ImagePositionPatient = [ORIGIN[0], ORIGIN[1], ORIGIN[2] + index * SPACING[0]]
        ds.SamplesPerPixel = 1
        ds.PhotometricInterpretation = "MONOCHROME2"
        ds.BitsAllocated = ds.BitsStored = 16
        ds.HighBit = 15
        ds.PixelRepresentation = 1
        ds.PixelData = pixels.tobytes()
        slices.append(ds)
    return slices


class FakePacs:
    """Serves one series over DICOMweb, whatever UIDs are asked for."""

    def __init__(self) -> None:
        self.series = ct_series()
        self.series_requests = 0

    def answer(self, path: str) -> tuple[int, str, bytes]:
        if path.endswith("/instances"):
            self.series_requests += 1
            entries = [{"00080018": {"vr": "UI", "Value": [d.SOPInstanceUID]}} for d in self.series]
            return 200, "application/dicom+json", json.dumps(entries).encode()
        uid = path.rsplit("/", 1)[-1]
        for ds in self.series:
            if ds.SOPInstanceUID == uid:
                buffer = io.BytesIO()
                ds.save_as(buffer, enforce_file_format=True)
                return 200, "application/dicom", buffer.getvalue()
        return 404, "text/plain", b""


@pytest.fixture()
def pacs(monkeypatch):
    fake = FakePacs()

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            status, content_type, body = fake.answer(self.path)
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *_args) -> None:
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    monkeypatch.setenv("DICOM_WEB_BASE_URL", f"http://127.0.0.1:{server.server_port}")
    monkeypatch.setenv("NO_PROXY", "127.0.0.1")
    yield fake
    server.shutdown()
    server.server_close()


@pytest.fixture()
def client(pacs, tmp_path, monkeypatch):
    from app import main

    monkeypatch.setenv("SEGMENTATION_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setattr(main, "_totalseg_version", lambda: "fake")
    with TestClient(main.app) as test_client:
        yield test_client


@pytest.fixture()
def total_segmentator(tmp_path, monkeypatch):
    """Install a `totalsegmentator` package with the given body of its one function.

    It sees `input` and `output` like the real one, and `write(name, center)`.
    """
    package = tmp_path / "packages" / "totalsegmentator"
    package.mkdir(parents=True)
    (package / "__init__.py").touch()
    tests_dir = Path(__file__).resolve().parent
    monkeypatch.setenv("PYTHONPATH", f"{package.parent}:{tests_dir.parent}")

    def install(body: str) -> None:
        (package / "python_api.py").write_text(
            "import os, signal, time\n"
            "import SimpleITK as sitk\n"
            "from tests.conftest import ball\n"
            "def totalsegmentator(*, input, output, **_options):\n"
            "    def write(name, center):\n"
            "        mask = sitk.GetImageFromArray(ball(center, 3).astype('uint8'))\n"
            "        mask.CopyInformation(sitk.ReadImage(input))\n"
            "        sitk.WriteImage(mask, f'{output}/{name}.nii.gz')\n"
            f"    {body}\n"
        )

    return install
