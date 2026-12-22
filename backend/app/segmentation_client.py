from __future__ import annotations

import logging
import os
import re
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import httpx

logger = logging.getLogger(__name__)

_CRED_RE = re.compile(r"(https?://)([^:]+:[^@]+)@")


def _redact_url(url: str) -> str:
    return _CRED_RE.sub(r"\1***:***@", url)


def segmenter_base_url() -> str:
    return os.getenv("SEGMENTER_URL", "http://segmenter:8200").rstrip("/")


def segmenter_timeout() -> float:
    try:
        return float(os.getenv("SEGMENTER_REQUEST_TIMEOUT", "30"))
    except ValueError:
        return 30.0


def segmentation_timeout() -> float:
    """How long one segmentation may take, in seconds."""
    try:
        return float(os.getenv("SEGMENTATION_JOB_TIMEOUT", "1800"))
    except ValueError:
        return 1800.0


def segmentation_data_dir() -> Path:
    path = Path(os.getenv("SEGMENTATION_DATA_DIR", "/data/segmentations"))
    path.mkdir(parents=True, exist_ok=True)
    return path


def _auth_headers() -> dict[str, str]:
    key = os.getenv("SEGMENTER_API_KEY")
    return {"X-Segmenter-Api-Key": key} if key else {}


def preprocess_for_medgemma(
    *,
    study_uid: str,
    series_uid: str,
    max_slices: int | None = None,
    window_preset: str | None = None,
    strategy: str | None = None,
    resize: int | None = None,
) -> dict[str, Any]:
    """Render a DICOM CT/MR series into MedGemma-ready slices.

    Synchronous segmenter call (typical <10s for a 200-slice CT). The response
    contains one inline ``data:image/png;base64,...`` per slice plus volume
    metadata (``modality``, ``window_preset``, ``slice_thickness``, ...).
    """
    url = f"{segmenter_base_url()}/preprocess/medgemma"
    payload: dict[str, Any] = {"study_uid": study_uid, "series_uid": series_uid}
    if max_slices is not None:
        payload["max_slices"] = max_slices
    if window_preset is not None:
        payload["window_preset"] = window_preset
    if strategy is not None:
        payload["strategy"] = strategy
    if resize is not None:
        payload["resize"] = resize

    timeout = float(os.getenv("SEGMENTER_PREPROCESS_TIMEOUT", "120"))
    logger.info("Requesting MedGemma volume preprocess from %s", _redact_url(url))
    with httpx.Client(timeout=timeout, headers=_auth_headers()) as client:
        response = client.post(url, json=payload)
        response.raise_for_status()
        return response.json()


def submit_segmentation(
    *,
    job_id: str,
    study_uid: str,
    series_uid: str,
    preset: str,
    options: dict[str, Any] | None = None,
) -> dict[str, Any]:
    url = f"{segmenter_base_url()}/segment/{preset}"
    payload = {
        "job_id": job_id,
        "study_uid": study_uid,
        "series_uid": series_uid,
        "options": options or {},
    }
    logger.info("Submitting segmentation job %s to %s", job_id, _redact_url(url))
    with httpx.Client(timeout=segmenter_timeout(), headers=_auth_headers()) as client:
        response = client.post(url, json=payload)
        response.raise_for_status()
        return response.json()


def get_job_status(job_id: str) -> dict[str, Any]:
    url = f"{segmenter_base_url()}/jobs/{job_id}"
    with httpx.Client(timeout=segmenter_timeout(), headers=_auth_headers()) as client:
        response = client.get(url)
        response.raise_for_status()
        return response.json()


def cancel_segmentation(job_id: str) -> None:
    """Stop the calculation, if there is one. Best effort: it only saves time."""
    try:
        with httpx.Client(timeout=segmenter_timeout(), headers=_auth_headers()) as client:
            client.delete(f"{segmenter_base_url()}/jobs/{job_id}").raise_for_status()
    except httpx.HTTPError as exc:
        logger.warning("Could not cancel segmentation %s: %s", job_id, exc)


def stream_mesh(job_id: str, label_id: int, *, fmt: str = "glb") -> Iterator[bytes]:
    url = f"{segmenter_base_url()}/jobs/{job_id}/mesh/{label_id}"
    params = {"format": fmt}
    with httpx.Client(timeout=None, headers=_auth_headers()) as client:
        with client.stream("GET", url, params=params) as response:
            response.raise_for_status()
            yield from response.iter_bytes()


def stream_mask(job_id: str, label_id: int) -> Iterator[bytes]:
    url = f"{segmenter_base_url()}/jobs/{job_id}/mask/{label_id}"
    with httpx.Client(timeout=None, headers=_auth_headers()) as client:
        with client.stream("GET", url) as response:
            response.raise_for_status()
            yield from response.iter_bytes()


def download_dicom_seg(job_id: str) -> bytes:
    """Pull the multi-class DICOM SEG object from the segmenter as bytes.

    The segmenter writes ``segmentation.dcm`` next to the manifest after
    meshing. Reading it back over HTTP keeps the orchestrator free from
    highdicom + ITK on its hot path.
    """
    url = f"{segmenter_base_url()}/jobs/{job_id}/dicom-seg"
    with httpx.Client(timeout=segmenter_timeout(), headers=_auth_headers()) as client:
        response = client.get(url)
        response.raise_for_status()
        return response.content
