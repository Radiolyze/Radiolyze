"""One segmentation, from the PACS to the manifest. Runs in its own process."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Callable
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, Field

from .config import dicom_seg_enabled, dicom_web_base_url, job_dir
from .dicom_loader import LoadedVolume, VolumeGeometryError, fetch_series_volume
from .dicom_seg import DicomSegArtifact, DicomSegUnavailable, build_dicom_seg
from .labels import LabeledMask
from .manifest import build_manifest, write_manifest
from .meshing import build_mesh
from .segment_bone import segment_bone
from .segment_total import TotalSegmentatorUnavailable, segment_total

logger = logging.getLogger(__name__)

Preset = Literal["bone", "total"]


class UnsuitableSeriesError(RuntimeError):
    """The series cannot be segmented with this preset, however often it is tried."""


# Failures that a second attempt would only repeat.
PERMANENT_ERRORS = (
    UnsuitableSeriesError,
    VolumeGeometryError,
    TotalSegmentatorUnavailable,
    MemoryError,
)


class JobRequest(BaseModel):
    # Names a directory, so nothing that could lead out of it.
    job_id: str = Field(..., pattern=r"^[\w-]+$")
    preset: Preset
    study_uid: str = Field(..., min_length=1)
    series_uid: str = Field(..., min_length=1)
    dicomweb_base_url: str | None = None
    options: dict[str, object] = Field(default_factory=dict)


def run_pipeline(job: JobRequest, report: Callable[[float], None]) -> dict[str, Any]:
    """Segment the series, write all files and return the manifest."""
    base_url = (job.dicomweb_base_url or dicom_web_base_url()).rstrip("/")
    out_dir = job_dir(job.job_id)
    report(0.05)

    loaded = asyncio.run(fetch_series_volume(base_url, job.study_uid, job.series_uid))
    report(0.2)
    if loaded.modality not in {"CT", "CTA"}:
        raise UnsuitableSeriesError(
            f"Segmentation requires a CT series; got modality={loaded.modality}"
        )
    loaded.require_geometry()

    if job.preset == "bone":
        masks = segment_bone(loaded.image)
    else:
        masks = segment_total(
            loaded.image,
            job_dir=out_dir,
            fast=bool(job.options.get("fast", True)),
            task=str(job.options.get("task", "total")),
        )
    report(0.65)

    artifacts = []
    warnings: list[str] = []
    for index, labeled in enumerate(masks, start=1):
        artifact = build_mesh(
            label_id=labeled.label_id,
            name=labeled.name,
            color=labeled.color,
            mask=labeled.array,
            reference=loaded.image,
            job_dir=out_dir,
        )
        if artifact is None:
            warnings.append(f"Empty mask for label {labeled.name}; skipped mesh export.")
        else:
            artifacts.append(artifact)
        report(0.65 + 0.3 * index / len(masks))

    manifest = build_manifest(
        job_id=job.job_id,
        preset=job.preset,
        study_uid=job.study_uid,
        series_uid=job.series_uid,
        modality=loaded.modality,
        reference=loaded.image,
        artifacts=artifacts,
        warnings=warnings,
        dicom_seg=_maybe_build_dicom_seg(job, masks, loaded, out_dir),
    )
    write_manifest(out_dir, manifest)
    return manifest


def _maybe_build_dicom_seg(
    job: JobRequest, masks: list[LabeledMask], loaded: LoadedVolume, out_dir: Path
) -> DicomSegArtifact | None:
    """Best-effort DICOM SEG export; never fails the job."""
    if not dicom_seg_enabled() or not masks:
        return None
    if loaded.source_datasets is None:
        logger.warning("Skipping DICOM SEG for %s: source datasets missing", job.job_id)
        return None
    try:
        return build_dicom_seg(
            masks=masks,
            source_datasets=loaded.source_datasets,
            reference=loaded.image,
            output_path=out_dir / "segmentation.dcm",
            series_description=f"Radiolyze {job.preset} segmentation",
        )
    except DicomSegUnavailable as exc:
        logger.info("DICOM SEG export skipped: %s", exc)
    except Exception:
        logger.exception("DICOM SEG export failed for %s; mesh export already done", job.job_id)
    return None
