"""The general-purpose inference job behind ``POST /api/v1/inference/queue``.

The only job that accepts free-form image inputs, among them file paths.
"""

from __future__ import annotations

from fastapi import HTTPException

from ...schemas import InferenceQueueRequest
from ...tasks import run_inference_job
from ...utils.hashing import compute_input_hash
from ...utils.inference import build_image_metadata
from ..exceptions import ValidationError
from ..image_paths import validate_image_paths
from ._common import JobSpec, QueueContext


def build_standard_job(ctx: QueueContext, payload: InferenceQueueRequest) -> JobSpec:
    findings_text = ctx.findings_text(payload.findings_text)
    image_urls = payload.image_urls or []
    try:
        image_paths = validate_image_paths(payload.image_paths)
    except ValidationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    image_refs = [ref.model_dump() for ref in (payload.image_refs or [])]
    if not findings_text and not image_urls and not image_paths and not image_refs:
        raise HTTPException(
            status_code=422,
            detail="At least one of findings_text, image_urls, image_paths, or image_refs is required",
        )

    image_metadata = build_image_metadata(image_urls, image_paths, image_refs)

    return JobSpec(
        task_fn=run_inference_job,
        input_hash=compute_input_hash(
            ctx.study_id, findings_text, image_urls, image_paths, image_refs
        ),
        audit_event_type="inference_queued",
        payload={
            "findings_text": findings_text,
            "image_urls": image_urls,
            "image_paths": image_paths,
            "image_refs": image_refs,
        },
        job_metadata={"image_refs": image_refs, **image_metadata},
        audit_metadata={"image_refs": image_refs, **image_metadata},
    )
