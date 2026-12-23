"""DICOMweb client for STOW-RS (store) and WADO-RS (retrieve) operations.

Uses the Orthanc DICOMweb plugin endpoint configured via ``DICOM_WEB_BASE_URL``
(default: ``http://orthanc:8042/dicom-web``).
"""

from __future__ import annotations

import logging
import os
import uuid

import httpx

logger = logging.getLogger(__name__)


def _dicom_web_base_url() -> str:
    return os.getenv("DICOM_WEB_BASE_URL", "http://orthanc:8042/dicom-web").rstrip("/")


def _orthanc_auth() -> tuple[str, str] | None:
    username = os.getenv("ORTHANC_USERNAME") or os.getenv("DICOM_WEB_USERNAME")
    password = os.getenv("ORTHANC_PASSWORD") or os.getenv("DICOM_WEB_PASSWORD")
    if username and password:
        return (username, password)
    return None


def _request_timeout() -> float:
    try:
        return float(os.getenv("DICOM_STORE_TIMEOUT", "30"))
    except ValueError:
        return 30.0


def store_dicom_object(study_instance_uid: str, dicom_bytes: bytes) -> str:
    """Store any DICOM object (SR, SEG, …) in Orthanc via STOW-RS.

    Sends a multipart/related POST request to the DICOMweb STOW-RS endpoint.
    Returns the Orthanc study URL for the stored object.

    Raises ``RuntimeError`` if the store request fails.
    """
    base_url = _dicom_web_base_url()
    stow_url = f"{base_url}/studies"
    boundary = uuid.uuid4().hex

    # Build multipart/related body per DICOMweb STOW-RS spec (PS3.18 §10.5.1)
    body = (
        (f"--{boundary}\r\nContent-Type: application/dicom\r\n\r\n").encode()
        + dicom_bytes
        + f"\r\n--{boundary}--\r\n".encode()
    )

    content_type = f'multipart/related; type="application/dicom"; boundary="{boundary}"'

    auth = _orthanc_auth()
    try:
        with httpx.Client(timeout=_request_timeout()) as client:
            response = client.post(
                stow_url,
                content=body,
                headers={"Content-Type": content_type},
                auth=auth,
            )
            response.raise_for_status()
    except httpx.HTTPError as exc:
        raise RuntimeError(f"STOW-RS store failed: {exc}") from exc

    instance_url = f"{base_url}/studies/{study_instance_uid}"
    logger.info("DICOM object stored via STOW-RS: %s", instance_url)
    return instance_url


def find_study(study_instance_uid: str) -> dict | None:
    """The patient and study attributes the PACS has, as DICOM JSON.

    Raises ``RuntimeError`` if the PACS does not answer.
    """
    try:
        with httpx.Client(timeout=_request_timeout()) as client:
            response = client.get(
                f"{_dicom_web_base_url()}/studies",
                params={
                    "StudyInstanceUID": study_instance_uid,
                    # Orthanc leaves these two out even with "all".
                    "includefield": "00081030,00080080",
                },
                headers={"Accept": "application/dicom+json"},
                auth=_orthanc_auth(),
            )
            response.raise_for_status()
            studies = response.json() if response.content else []
    except (httpx.HTTPError, ValueError) as exc:
        raise RuntimeError(f"QIDO-RS study lookup failed: {exc}") from exc

    for study in studies:
        # The UID may contain a wildcard, or the server may ignore the filter.
        if study.get("0020000D", {}).get("Value") == [study_instance_uid]:
            return study
    return None


def store_sr(study_instance_uid: str, sr_bytes: bytes) -> str:
    """Backwards-compatible alias. Prefer :func:`store_dicom_object`."""
    return store_dicom_object(study_instance_uid, sr_bytes)


def retrieve_rendered_frame(
    study_uid: str, series_uid: str, instance_uid: str, frame: int = 1
) -> bytes:
    """Retrieve a rendered JPEG frame from Orthanc via WADO-RS /rendered."""
    base_url = _dicom_web_base_url()
    url = (
        f"{base_url}/studies/{study_uid}/series/{series_uid}"
        f"/instances/{instance_uid}/frames/{frame}/rendered"
    )
    auth = _orthanc_auth()
    with httpx.Client(timeout=_request_timeout()) as client:
        response = client.get(url, headers={"Accept": "image/jpeg"}, auth=auth)
        response.raise_for_status()
    return response.content


def retrieve_and_cache_frame(image_ref: dict) -> str:
    """Fetch frame bytes from Orthanc, cache 5 min in Redis, return base64 data URL."""
    import base64

    from .queue import get_redis

    study = image_ref["study_id"]
    series = image_ref["series_id"]
    instance = image_ref["instance_id"]
    # Counted from 1, like the frame number in DICOMweb and in the ref's own URLs.
    frame = max(int(image_ref.get("frame_index") or 1), 1)
    cache_key = f"frame:{study}:{series}:{instance}:{frame}"

    redis_client = get_redis()
    cached = redis_client.get(cache_key)
    if not cached:
        cached = retrieve_rendered_frame(study, series, instance, frame)
        redis_client.setex(cache_key, 300, cached)

    encoded = base64.b64encode(cached).decode("ascii")
    return f"data:image/jpeg;base64,{encoded}"
