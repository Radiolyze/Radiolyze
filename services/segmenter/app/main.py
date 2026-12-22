from __future__ import annotations

import asyncio
import json
import logging
import secrets
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal

from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from .config import (
    data_root,
    dicom_seg_enabled,
    dicom_web_base_url,
    gpu_available,
    segmenter_api_key,
)
from .dicom_loader import fetch_series_volume
from .jobs import JobState, runner
from .medgemma_preprocess import (
    MAX_MODEL_SLICES,
    env_default_preset,
    env_default_resize,
    env_default_strategy,
    env_max_slices,
    preprocess_volume,
)
from .pipeline import JobRequest, Preset

logger = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO)


@asynccontextmanager
async def _lifespan(_: FastAPI) -> AsyncIterator[None]:
    yield
    runner.shutdown()


app = FastAPI(title="Radiolyze Segmenter", version="0.1.0", lifespan=_lifespan)

_API_KEY_HEADER = "X-Segmenter-Api-Key"


def require_api_key(
    x_segmenter_api_key: str | None = Header(default=None, alias=_API_KEY_HEADER),
) -> None:
    """Shared-secret auth between the backend/worker and this microservice.

    Anyone who can reach ``SEGMENTER_URL`` on the network can otherwise submit
    segmentation jobs and download masks/meshes derived from patient DICOM
    data. Gated on every route below except ``/health``, which the compose
    healthcheck calls unauthenticated from inside the container.
    """
    expected = segmenter_api_key()
    if not expected:
        logger.warning("SEGMENTER_API_KEY is not set; accepting unauthenticated segmenter request.")
        return
    if not x_segmenter_api_key or not secrets.compare_digest(x_segmenter_api_key, expected):
        raise HTTPException(status_code=401, detail="Invalid or missing API key")


class SegmentRequest(BaseModel):
    job_id: str = Field(..., pattern=r"^[\w-]+$")
    study_uid: str = Field(..., min_length=1)
    series_uid: str = Field(..., min_length=1)
    dicomweb_base_url: str | None = None
    options: dict[str, object] = Field(default_factory=dict)


class SegmentAck(BaseModel):
    job_id: str
    status: str


class JobStatusResponse(BaseModel):
    job_id: str
    status: str
    progress: float
    error: str | None = None
    # Whether a failed job may succeed if it is started again as it is.
    retryable: bool = False
    manifest: dict | None = None


def _totalseg_version() -> str | None:
    try:
        from importlib.metadata import version

        return version("totalsegmentator")
    except Exception:
        return None


def _highdicom_version() -> str | None:
    try:
        from importlib.metadata import version

        return version("highdicom")
    except Exception:
        return None


@app.get("/health")
def health() -> dict:
    version = _totalseg_version()
    presets = ["bone"]
    if version is not None:
        presets.append("total")
    return {
        "status": "ok",
        "gpu": gpu_available(),
        "totalseg_version": version,
        "highdicom_version": _highdicom_version(),
        "dicom_seg_enabled": dicom_seg_enabled(),
        "presets": presets,
    }


def _submit(payload: SegmentRequest, preset: Preset) -> SegmentAck:
    state = runner.submit(JobRequest(preset=preset, **payload.model_dump()))
    return SegmentAck(job_id=payload.job_id, status=state.status)


@app.post("/segment/bone", response_model=SegmentAck, status_code=202)
def segment_bone_endpoint(
    payload: SegmentRequest, _: None = Depends(require_api_key)
) -> SegmentAck:
    return _submit(payload, "bone")


@app.post("/segment/total", response_model=SegmentAck, status_code=202)
def segment_total_endpoint(
    payload: SegmentRequest, _: None = Depends(require_api_key)
) -> SegmentAck:
    if _totalseg_version() is None:
        raise HTTPException(
            status_code=503,
            detail="totalsegmentator is not installed in this image. "
            "Rebuild with the M2 requirements.",
        )
    return _submit(payload, "total")


def _load_manifest(job_id: str) -> dict | None:
    manifest_path = data_root() / job_id / "manifest.json"
    if not manifest_path.is_file():
        return None
    try:
        return json.loads(manifest_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return None


@app.get("/jobs/{job_id}", response_model=JobStatusResponse)
def job_status(job_id: str, _: None = Depends(require_api_key)) -> JobStatusResponse:
    state = runner.get(job_id)
    # Jobs from before the state was a file have only the manifest.
    if state is None and _load_manifest(job_id) is not None:
        state = JobState("done", 1.0)
    if state is None:
        raise HTTPException(status_code=404, detail="Unknown job")
    return JobStatusResponse(
        job_id=job_id,
        status=state.status,
        progress=state.progress,
        error=state.error,
        retryable=state.retryable,
        manifest=_load_manifest(job_id) if state.status == "done" else None,
    )


@app.delete("/jobs/{job_id}", status_code=204)
def cancel_job(job_id: str, _: None = Depends(require_api_key)) -> None:
    """Stop the calculation. Nothing happens if it is over or unknown."""
    runner.cancel(job_id)


@app.get("/jobs/{job_id}/manifest")
def job_manifest(job_id: str, _: None = Depends(require_api_key)) -> dict:
    manifest = _load_manifest(job_id)
    if manifest is None:
        raise HTTPException(status_code=404, detail="Manifest not yet available")
    return manifest


def _safe_label_path(
    job_id: str, label_id: int, *, kind: Literal["mesh", "mask"], ext: str
) -> Path:
    if kind == "mesh":
        sub = "meshes"
        filename = f"{label_id}.{ext}"
    else:
        # Find the mask by label prefix (filenames embed the label name).
        manifest = _load_manifest(job_id) or {}
        label_entry = next(
            (item for item in manifest.get("labels", []) if int(item["id"]) == label_id),
            None,
        )
        if not label_entry:
            raise HTTPException(status_code=404, detail="Label not found in manifest")
        sub = "masks"
        filename = f"{label_id}_{label_entry['name']}.nii.gz"

    candidate = (data_root() / job_id / sub / filename).resolve()
    base = (data_root() / job_id).resolve()
    try:
        candidate.relative_to(base)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Path traversal rejected") from exc
    if not candidate.is_file():
        raise HTTPException(status_code=404, detail=f"{kind} file not found")
    return candidate


@app.get("/jobs/{job_id}/mesh/{label_id}")
def mesh_file(
    job_id: str,
    label_id: int,
    format: Literal["glb", "vtp"] = Query("glb"),
    _: None = Depends(require_api_key),
) -> FileResponse:
    ext = "glb" if format == "glb" else "vtp"
    media = "model/gltf-binary" if format == "glb" else "application/vnd.kitware.vtp+xml"
    path = _safe_label_path(job_id, label_id, kind="mesh", ext=ext)
    return FileResponse(path, media_type=media, filename=path.name)


@app.get("/jobs/{job_id}/mask/{label_id}")
def mask_file(job_id: str, label_id: int, _: None = Depends(require_api_key)) -> FileResponse:
    path = _safe_label_path(job_id, label_id, kind="mask", ext="nii.gz")
    return FileResponse(path, media_type="application/octet-stream", filename=path.name)


class PreprocessRequest(BaseModel):
    study_uid: str = Field(..., min_length=1)
    series_uid: str = Field(..., min_length=1)
    dicomweb_base_url: str | None = None
    max_slices: int | None = Field(default=None, ge=1, le=MAX_MODEL_SLICES)
    window_preset: Literal["auto", "lung", "mediastinum", "bone", "abdomen", "mr"] | None = None
    strategy: Literal["uniform", "central"] | None = None
    resize: int | None = Field(default=None, ge=64, le=2048)


class PreprocessSlice(BaseModel):
    index: int
    source_index: int
    z_position: float | None = None
    instance_uid: str | None = None
    instance_number: int | None = None
    data_url: str


class PreprocessResponse(BaseModel):
    modality: str
    window_preset: str
    strategy: str
    selected_count: int
    total_count: int
    resize: int
    pixel_spacing: list[float] | None = None
    slice_thickness: float | None = None
    series_uid: str
    study_uid: str
    slices: list[PreprocessSlice]


@app.post("/preprocess/medgemma", response_model=PreprocessResponse)
def preprocess_for_medgemma(
    payload: PreprocessRequest, _: None = Depends(require_api_key)
) -> PreprocessResponse:
    """Render a DICOM CT/MR series into MedGemma-ready slice data URLs.

    Not ``async``: FastAPI then runs it in a thread, and other requests are
    answered meanwhile.

    Synchronous: typical 200-slice CT preprocesses in <10 s and the response
    is sized for an inline vLLM chat-completion call.
    """
    base_url = (payload.dicomweb_base_url or dicom_web_base_url()).rstrip("/")
    try:
        loaded = asyncio.run(fetch_series_volume(base_url, payload.study_uid, payload.series_uid))
    except Exception as exc:  # noqa: BLE001
        logger.exception("Volume fetch failed for %s/%s", payload.study_uid, payload.series_uid)
        raise HTTPException(status_code=502, detail=f"DICOMweb fetch failed: {exc}") from exc

    if loaded.modality.upper() not in {"CT", "CTA", "MR", "MRI"}:
        raise HTTPException(
            status_code=415,
            detail=f"Unsupported modality for volume preprocessing: {loaded.modality}",
        )

    try:
        result = preprocess_volume(
            loaded,
            max_slices=payload.max_slices or env_max_slices(),
            window_preset=payload.window_preset or env_default_preset(),
            strategy=payload.strategy or env_default_strategy(),
            resize=payload.resize or env_default_resize(),
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    return PreprocessResponse(
        modality=result.modality,
        window_preset=result.window_preset,
        strategy=result.strategy,
        selected_count=result.selected_count,
        total_count=result.total_count,
        resize=result.resize,
        pixel_spacing=list(result.pixel_spacing) if result.pixel_spacing else None,
        slice_thickness=result.slice_thickness,
        series_uid=payload.series_uid,
        study_uid=payload.study_uid,
        slices=[
            PreprocessSlice(
                index=s.index,
                source_index=s.source_index,
                z_position=s.z_position,
                instance_uid=s.instance_uid,
                instance_number=s.instance_number,
                data_url=s.data_url,
            )
            for s in result.slices
        ],
    )


@app.get("/jobs/{job_id}/dicom-seg")
def dicom_seg_file(job_id: str, _: None = Depends(require_api_key)) -> FileResponse:
    """Return the multi-class DICOM SEG produced after the meshing pass."""
    candidate = (data_root() / job_id / "segmentation.dcm").resolve()
    base = (data_root() / job_id).resolve()
    try:
        candidate.relative_to(base)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Path traversal rejected") from exc
    if not candidate.is_file():
        raise HTTPException(
            status_code=404,
            detail="DICOM SEG not available (job still running, "
            "highdicom missing, or SEG export disabled)",
        )
    return FileResponse(
        candidate,
        media_type="application/dicom",
        filename=f"{job_id}.dcm",
    )
