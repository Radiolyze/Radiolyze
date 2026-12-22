from __future__ import annotations

import logging
import os
import time
import uuid
from typing import Any

import httpx
from rq import get_current_job
from sqlalchemy.orm import Session

from .audit import add_audit_event
from .db import SessionLocal
from .dicom_client import retrieve_and_cache_frame
from .inference_clients import (
    generate_comparison_text,
    generate_inference_summary_text,
    generate_localize_findings,
    generate_volume_inference_summary,
)
from .models import InferenceJob, Report, SegmentationJob
from .queue import get_dead_letter_queue, get_queue_name, get_segmentation_queue_name
from .segmentation_client import (
    cancel_segmentation,
    get_job_status,
    segmentation_timeout,
    submit_segmentation,
)
from .tracing import get_tracer, traced_task
from .utils.inference import build_image_metadata
from .utils.time import format_datetime, utc_now
from .ws_events import publish_report_status

logger = logging.getLogger(__name__)

DEAD_LETTER_TTL = int(os.getenv("DEAD_LETTER_TTL", str(7 * 24 * 3600)))


def _required_str(payload: dict[str, Any], key: str) -> str:
    """Read a payload key the job cannot run without.

    The API schemas that enqueue these jobs declare the DICOM UIDs as required with
    ``min_length=1``, but the payload arrives here as a plain dict, so a job replayed or
    enqueued by hand can carry ``None``. That used to travel several layers down into
    ``preprocess_for_medgemma``, where it fails as an unrelated-looking segmenter error.
    Fail here instead, naming the key.
    """
    value = payload.get(key)
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"Job payload is missing a usable {key!r}")
    return value


def _idle_payload(report_status: str | None = None) -> dict[str, Any]:
    """The end-of-job status payload, carrying the report status when it is known."""
    payload: dict[str, Any] = {"aiStatus": "idle"}
    if report_status:
        payload["status"] = report_status
    return payload


def _get_or_create_inference_job(
    db: Session,
    *,
    job_id: str | None,
    report_id: str | None,
    study_id: str | None,
    model_version: str,
    input_hash: str | None,
    metadata_json: dict[str, Any],
) -> InferenceJob:
    """Fetch an existing queued InferenceJob row or create one.

    Shared by all inference task entry points to avoid duplicating the
    get-or-create boilerplate.
    """
    job = db.get(InferenceJob, job_id) if job_id else None
    if job:
        return job
    job = InferenceJob(
        id=job_id or str(uuid.uuid4()),
        report_id=report_id,
        study_id=study_id,
        status="queued",
        model_version=model_version,
        input_hash=input_hash,
        queued_at=utc_now(),
        metadata_json=metadata_json,
    )
    db.add(job)
    db.commit()
    return job


def _mark_inference_job_failed(db, job_id: str | None, exc: Exception) -> None:
    """Best-effort: mark an InferenceJob row as failed, swallowing secondary errors."""
    if not job_id:
        return
    try:
        failed_job = db.get(InferenceJob, job_id)
        if failed_job:
            failed_job.status = "failed"
            failed_job.completed_at = utc_now()
            failed_job.error_message = str(exc)[:1000]
            db.commit()
    except Exception:
        logger.exception("Failed to update inference job %s status to failed", job_id)


def _mark_inference_job_retrying(db, job_id: str | None, exc: Exception) -> None:
    """Best-effort: reset an InferenceJob row to 'queued' after a transient
    failure that RQ will retry, so its status reflects reality instead of
    showing a stale 'started'."""
    if not job_id:
        return
    try:
        job = db.get(InferenceJob, job_id)
        if job:
            job.status = "queued"
            job.error_message = str(exc)[:1000]
            db.commit()
    except Exception:
        logger.exception("Failed to reset inference job %s status for retry", job_id)


def _retries_remaining() -> int | None:
    """Retries left on the currently-executing RQ job.

    Returns ``None`` outside a worker context (e.g. a task invoked directly
    in tests) or when the job wasn't enqueued with a retry policy - both
    cases fall back to "this is the only/final attempt".
    """
    try:
        job = get_current_job()
    except Exception:
        return None
    return job.retries_left if job is not None else None


def _route_to_dead_letter(
    task_fn, payload: dict[str, Any], job_id: str | None, *, queue_name: str | None = None
) -> None:
    """Move an exhausted job's payload onto a dedicated, unconsumed
    dead-letter queue so operators can see/count permanently-failed jobs
    (see ``app.worker`` - no worker listens on `failed-*` queues) instead of
    them only ever showing up as a DB row with status='failed'.
    """
    try:
        dead_letter_queue = get_dead_letter_queue(queue_name or get_queue_name())
        # RQ job IDs may only contain letters, numbers, underscores and
        # dashes - job_id is a uuid4, so a dash-joined prefix is safe.
        dead_letter_queue.enqueue(
            task_fn,
            payload,
            job_id=f"dead-letter-{job_id}" if job_id else None,
            failure_ttl=DEAD_LETTER_TTL,
            result_ttl=DEAD_LETTER_TTL,
        )
    except Exception:
        logger.exception("Failed to route job %s to the dead-letter queue", job_id)


def _handle_inference_failure(
    db,
    *,
    task_fn,
    payload: dict[str, Any],
    job_id: str | None,
    exc: Exception,
    report_id: str | None,
    study_id: str | None,
    requested_by: str,
    failed_event_type: str,
    failed_metadata: dict[str, Any],
) -> None:
    """Shared tail of every inference task's except-block.

    On an attempt RQ will still retry (``retries_left > 0``), just reset the
    job row back to 'queued' and audit a retry event. Only on the final
    attempt do we mark the job permanently failed, audit the failure, and
    route the payload to the dead-letter queue.
    """
    # The failure may have been one of the database, and left a broken transaction.
    db.rollback()
    retries_left = _retries_remaining()
    if retries_left is not None and retries_left > 0:
        _mark_inference_job_retrying(db, job_id, exc)
        publish_report_status(report_id, {"aiStatus": "queued"})
        add_audit_event(
            db,
            event_type=f"{failed_event_type}_retry_scheduled",
            actor_id=requested_by,
            report_id=report_id,
            study_id=study_id,
            metadata={
                "job_id": job_id,
                "retries_left": retries_left,
                "error": str(exc),
                **failed_metadata,
            },
            source="worker",
        )
        db.commit()
        return

    _mark_inference_job_failed(db, job_id, exc)
    publish_report_status(report_id, {"aiStatus": "error"})
    add_audit_event(
        db,
        event_type=failed_event_type,
        actor_id=requested_by,
        report_id=report_id,
        study_id=study_id,
        metadata={"job_id": job_id, "error": str(exc), **failed_metadata},
        source="worker",
    )
    db.commit()
    _route_to_dead_letter(task_fn, payload, job_id)


def _mark_segmentation_job_retrying(db, job_id: str, exc: Exception) -> None:
    """Best-effort: reset a SegmentationJob row to 'queued' after a transient
    failure that RQ will retry."""
    try:
        job = db.get(SegmentationJob, job_id)
        if job:
            job.status = "queued"
            job.error_message = str(exc)[:1000]
            job.updated_at = utc_now()
            db.commit()
    except Exception:
        logger.exception("Failed to reset segmentation job %s status for retry", job_id)


def _mark_segmentation_job_failed(db, job_id: str, exc: Exception) -> None:
    """Best-effort: mark a SegmentationJob row as failed, swallowing secondary errors."""
    try:
        job = db.get(SegmentationJob, job_id)
        if job:
            job.status = "failed"
            job.error_message = str(exc)[:1000]
            job.updated_at = utc_now()
            db.commit()
    except Exception:
        logger.exception("Failed to mark segmentation job %s as failed", job_id)


def _handle_segmentation_failure(
    db,
    *,
    payload: dict[str, Any],
    job_id: str,
    exc: Exception,
    study_uid: str | None,
    series_uid: str | None,
    preset: str,
    requested_by: str,
    is_permanent: bool = False,
) -> None:
    """Segmentation counterpart of ``_handle_inference_failure``.

    A permanent failure is final at once. It is not a matter for operators
    either, so it stays out of the dead-letter queue.
    """
    db.rollback()
    retries_left = 0 if is_permanent else _retries_remaining()
    if retries_left is not None and retries_left > 0:
        _mark_segmentation_job_retrying(db, job_id, exc)
        add_audit_event(
            db,
            event_type="segmentation_retry_scheduled",
            actor_id=requested_by,
            study_id=study_uid,
            metadata={
                "job_id": job_id,
                "preset": preset,
                "series_uid": series_uid,
                "retries_left": retries_left,
                "error": str(exc),
            },
            source="worker",
        )
        db.commit()
        return

    _mark_segmentation_job_failed(db, job_id, exc)
    add_audit_event(
        db,
        event_type="segmentation_failed",
        actor_id=requested_by,
        study_id=study_uid,
        metadata={
            "job_id": job_id,
            "preset": preset,
            "series_uid": series_uid,
            "error": str(exc),
        },
        source="worker",
    )
    db.commit()
    if not is_permanent:
        _route_to_dead_letter(
            run_segmentation_job, payload, job_id, queue_name=get_segmentation_queue_name()
        )


@traced_task("task.inference")
def run_inference_job(payload: dict[str, Any]) -> dict[str, Any]:
    report_id = payload.get("report_id")
    study_id = payload.get("study_id")
    findings_text = payload.get("findings_text")
    image_urls = payload.get("image_urls") or []
    image_paths = payload.get("image_paths") or []
    image_refs = payload.get("image_refs") or []
    requested_by = payload.get("requested_by") or "system"
    requested_model_version = payload.get("model_version") or "mock-medgemma-0.1"
    input_hash = payload.get("input_hash")
    job_id = payload.get("job_id")
    image_metadata = build_image_metadata(image_urls, image_paths, image_refs)

    db = SessionLocal()
    try:
        job = _get_or_create_inference_job(
            db,
            job_id=job_id,
            report_id=report_id,
            study_id=study_id,
            model_version=requested_model_version,
            input_hash=input_hash,
            metadata_json={"image_refs": image_refs},
        )

        started_at = utc_now()
        job.status = "started"
        job.started_at = started_at
        job.error_message = None
        db.commit()

        publish_report_status(report_id, {"aiStatus": "processing"})

        add_audit_event(
            db,
            event_type="inference_started",
            actor_id=requested_by,
            report_id=report_id,
            study_id=study_id,
            metadata={
                "job_id": job.id,
                "model_version": requested_model_version,
                "requested_model": requested_model_version,
                "input_hash": input_hash,
                "image_refs": image_refs,
                **image_metadata,
            },
            source="worker",
        )
        db.commit()

        # In here, so that an unreachable PACS fails the job instead of leaving
        # it "queued" forever.
        if not image_urls and image_refs:
            image_urls = [retrieve_and_cache_frame(ref) for ref in image_refs]
            image_metadata = build_image_metadata(image_urls, image_paths, image_refs)

        with get_tracer(__name__).start_as_current_span("inference.llm_call"):
            summary, confidence, resolved_model, metadata = generate_inference_summary_text(
                findings_text,
                model_name=requested_model_version,
                image_urls=image_urls,
                image_paths=image_paths,
                image_refs=image_refs,
            )
        completed_at = utc_now()
        output_summary = summary[:240]

        job.status = "finished"
        job.completed_at = completed_at
        job.summary_text = summary
        job.confidence = confidence
        job.model_version = resolved_model
        job.metadata_json = {
            **(job.metadata_json or {}),
            **(metadata or {}),
            "requested_model": requested_model_version,
            "resolved_model": resolved_model,
            "image_refs": image_refs,
        }
        db.commit()

        add_audit_event(
            db,
            event_type="inference_completed",
            actor_id=requested_by,
            report_id=report_id,
            study_id=study_id,
            metadata={
                "job_id": job.id,
                "model_version": resolved_model,
                "requested_model": requested_model_version,
                "resolved_model": resolved_model,
                "input_hash": input_hash,
                "output_summary": output_summary,
                "confidence": confidence,
                "image_refs": image_refs,
                **(metadata or {}),
                **image_metadata,
            },
            source="worker",
        )
        db.commit()

        report_status: str | None = None
        if report_id:
            report = db.get(Report, report_id)
            if report:
                report_status = report.status

        # The result stays on the job. A user decides what enters the report,
        # which may have been edited or signed while the model was running.
        publish_report_status(report_id, _idle_payload(report_status))

        return {
            "summary": summary,
            "confidence": confidence,
            "model_version": resolved_model,
            "completed_at": format_datetime(completed_at),
        }
    except Exception as exc:
        _handle_inference_failure(
            db,
            task_fn=run_inference_job,
            payload=payload,
            job_id=job_id,
            exc=exc,
            report_id=report_id,
            study_id=study_id,
            requested_by=requested_by,
            failed_event_type="inference_failed",
            failed_metadata={
                "model_version": requested_model_version,
                "requested_model": requested_model_version,
                "input_hash": input_hash,
                "image_refs": image_refs,
                **image_metadata,
            },
        )
        raise
    finally:
        db.close()


@traced_task("task.localize")
def run_localize_job(payload: dict[str, Any]) -> dict[str, Any]:
    """Run single-frame localization; returns findings for overlay."""
    report_id = payload.get("report_id")
    study_id = payload.get("study_id")
    image_ref = payload.get("image_ref") or {}
    mode = payload.get("mode") or "cxr_finding"
    requested_by = payload.get("requested_by") or "system"
    requested_model_version = payload.get("model_version") or "mock-medgemma-0.1"
    input_hash = payload.get("input_hash")
    job_id = payload.get("job_id")

    db = SessionLocal()
    try:
        job = _get_or_create_inference_job(
            db,
            job_id=job_id,
            report_id=report_id,
            study_id=study_id,
            model_version=requested_model_version,
            input_hash=input_hash,
            metadata_json={"image_ref": image_ref, "job_type": "localize"},
        )

        started_at = utc_now()
        job.status = "started"
        job.started_at = started_at
        job.error_message = None
        db.commit()

        publish_report_status(report_id, {"aiStatus": "processing"})

        add_audit_event(
            db,
            event_type="inference_started",
            actor_id=requested_by,
            report_id=report_id,
            study_id=study_id,
            metadata={
                "job_id": job.id,
                "job_type": "localize",
                "model_version": requested_model_version,
                "image_ref": image_ref,
            },
            source="worker",
        )
        db.commit()

        with get_tracer(__name__).start_as_current_span("localize.llm_call"):
            findings, resolved_model, metadata = generate_localize_findings(
                image_ref,
                model_name=requested_model_version,
                mode=mode,
            )
        completed_at = utc_now()
        summary = f"Localized {len(findings)} finding(s)" if findings else "No findings"

        job.status = "finished"
        job.completed_at = completed_at
        job.summary_text = summary
        confidences = [
            f.get("confidence", 0.0)
            for f in findings
            if isinstance(f.get("confidence"), (int, float))
        ]
        job.confidence = sum(confidences) / len(confidences) if confidences else 0.0
        job.model_version = resolved_model
        job.metadata_json = {
            **(job.metadata_json or {}),
            "requested_model": requested_model_version,
            "resolved_model": resolved_model,
            "image_ref": image_ref,
            "findings": findings,
            **(metadata or {}),
        }
        db.commit()

        add_audit_event(
            db,
            event_type="inference_completed",
            actor_id=requested_by,
            report_id=report_id,
            study_id=study_id,
            metadata={
                "job_id": job.id,
                "job_type": "localize",
                "model_version": resolved_model,
                "requested_model": requested_model_version,
                "findings_count": len(findings),
                "image_ref": image_ref,
            },
            source="worker",
        )
        db.commit()

        publish_report_status(report_id, {"aiStatus": "idle"})

        return {
            "summary": summary,
            "findings": findings,
            "model_version": resolved_model,
            "completed_at": format_datetime(completed_at),
        }
    except Exception as exc:
        _handle_inference_failure(
            db,
            task_fn=run_localize_job,
            payload=payload,
            job_id=job_id,
            exc=exc,
            report_id=report_id,
            study_id=study_id,
            requested_by=requested_by,
            failed_event_type="inference_failed",
            failed_metadata={
                "job_type": "localize",
                "model_version": requested_model_version,
                "image_ref": image_ref,
            },
        )
        raise
    finally:
        db.close()


@traced_task("task.volume")
def run_volume_inference_job(payload: dict[str, Any]) -> dict[str, Any]:
    """Drive a volume-based inference job (P0.B): segmenter preprocess + vLLM."""
    report_id = payload.get("report_id")
    study_id = payload.get("study_id")
    study_uid = _required_str(payload, "study_uid")
    series_uid = _required_str(payload, "series_uid")
    findings_text = payload.get("findings_text")
    max_slices = payload.get("max_slices")
    window_preset = payload.get("window_preset")
    strategy = payload.get("strategy")
    requested_by = payload.get("requested_by") or "system"
    requested_model_version = payload.get("model_version") or "mock-medgemma-volume-0.1"
    input_hash = payload.get("input_hash")
    job_id = payload.get("job_id")

    db = SessionLocal()
    try:
        job = _get_or_create_inference_job(
            db,
            job_id=job_id,
            report_id=report_id,
            study_id=study_id,
            model_version=requested_model_version,
            input_hash=input_hash,
            metadata_json={
                "job_type": "volume_inference",
                "study_uid": study_uid,
                "series_uid": series_uid,
                "max_slices": max_slices,
                "window_preset": window_preset,
                "strategy": strategy,
            },
        )

        job.status = "started"
        job.started_at = utc_now()
        job.error_message = None
        db.commit()

        publish_report_status(report_id, {"aiStatus": "processing"})

        add_audit_event(
            db,
            event_type="inference_volume_started",
            actor_id=requested_by,
            report_id=report_id,
            study_id=study_id,
            metadata={
                "job_id": job.id,
                "job_type": "volume_inference",
                "study_uid": study_uid,
                "series_uid": series_uid,
                "max_slices": max_slices,
                "window_preset": window_preset,
                "strategy": strategy,
            },
            source="worker",
        )
        db.commit()

        summary, confidence, resolved_model, metadata = generate_volume_inference_summary(
            study_uid=study_uid,
            series_uid=series_uid,
            findings_text=findings_text,
            max_slices=max_slices,
            window_preset=window_preset,
            strategy=strategy,
            model_name=requested_model_version,
        )
        completed_at = utc_now()
        output_summary = (summary or "")[:240]

        job.status = "finished"
        job.completed_at = completed_at
        job.summary_text = summary
        job.confidence = confidence
        job.model_version = resolved_model
        job.metadata_json = {
            **(job.metadata_json or {}),
            **(metadata or {}),
            "requested_model": requested_model_version,
            "resolved_model": resolved_model,
        }
        db.commit()

        add_audit_event(
            db,
            event_type="inference_volume_completed",
            actor_id=requested_by,
            report_id=report_id,
            study_id=study_id,
            metadata={
                "job_id": job.id,
                "job_type": "volume_inference",
                "model_version": resolved_model,
                "requested_model": requested_model_version,
                "resolved_model": resolved_model,
                "study_uid": study_uid,
                "series_uid": series_uid,
                "output_summary": output_summary,
                "confidence": confidence,
                **(metadata or {}),
            },
            source="worker",
        )
        db.commit()

        report_status: str | None = None
        if report_id:
            report = db.get(Report, report_id)
            if report:
                report_status = report.status

        # The result stays on the job. A user decides what enters the report,
        # which may have been edited or signed while the model was running.
        publish_report_status(report_id, _idle_payload(report_status))

        return {
            "summary": summary,
            "confidence": confidence,
            "model_version": resolved_model,
            "completed_at": format_datetime(completed_at),
        }
    except Exception as exc:
        _handle_inference_failure(
            db,
            task_fn=run_volume_inference_job,
            payload=payload,
            job_id=job_id,
            exc=exc,
            report_id=report_id,
            study_id=study_id,
            requested_by=requested_by,
            failed_event_type="inference_volume_failed",
            failed_metadata={
                "job_type": "volume_inference",
                "study_uid": study_uid,
                "series_uid": series_uid,
            },
        )
        raise
    finally:
        db.close()


@traced_task("task.comparison")
def run_comparison_inference_job(payload: dict[str, Any]) -> dict[str, Any]:
    """Drive a longitudinal comparison job (P1.A)."""
    report_id = payload.get("report_id")
    study_id = payload.get("study_id")
    study_uid = _required_str(payload, "study_uid")
    series_uid = _required_str(payload, "series_uid")
    prior_study_uid = _required_str(payload, "prior_study_uid")
    prior_series_uid = _required_str(payload, "prior_series_uid")
    time_delta_days = payload.get("time_delta_days")
    findings_text = payload.get("findings_text")
    max_slices = payload.get("max_slices")
    window_preset = payload.get("window_preset")
    requested_by = payload.get("requested_by") or "system"
    requested_model_version = payload.get("model_version") or "mock-medgemma-comparison-0.1"
    input_hash = payload.get("input_hash")
    job_id = payload.get("job_id")

    db = SessionLocal()
    try:
        job = _get_or_create_inference_job(
            db,
            job_id=job_id,
            report_id=report_id,
            study_id=study_id,
            model_version=requested_model_version,
            input_hash=input_hash,
            metadata_json={
                "job_type": "comparison_inference",
                "study_uid": study_uid,
                "series_uid": series_uid,
                "prior_study_uid": prior_study_uid,
                "prior_series_uid": prior_series_uid,
                "time_delta_days": time_delta_days,
            },
        )

        job.status = "started"
        job.started_at = utc_now()
        job.error_message = None
        db.commit()

        publish_report_status(report_id, {"aiStatus": "processing"})

        add_audit_event(
            db,
            event_type="inference_comparison_started",
            actor_id=requested_by,
            report_id=report_id,
            study_id=study_id,
            metadata={
                "job_id": job.id,
                "job_type": "comparison_inference",
                "study_uid": study_uid,
                "series_uid": series_uid,
                "prior_study_uid": prior_study_uid,
                "prior_series_uid": prior_series_uid,
                "time_delta_days": time_delta_days,
            },
            source="worker",
        )
        db.commit()

        summary, confidence, resolved_model, metadata = generate_comparison_text(
            current_study_uid=study_uid,
            current_series_uid=series_uid,
            prior_study_uid=prior_study_uid,
            prior_series_uid=prior_series_uid,
            time_delta_days=time_delta_days,
            findings_text=findings_text,
            max_slices=max_slices,
            window_preset=window_preset,
            model_name=requested_model_version,
        )
        completed_at = utc_now()

        job.status = "finished"
        job.completed_at = completed_at
        job.summary_text = summary
        job.confidence = confidence
        job.model_version = resolved_model
        job.metadata_json = {
            **(job.metadata_json or {}),
            **(metadata or {}),
            "requested_model": requested_model_version,
            "resolved_model": resolved_model,
        }
        db.commit()

        add_audit_event(
            db,
            event_type="inference_comparison_completed",
            actor_id=requested_by,
            report_id=report_id,
            study_id=study_id,
            metadata={
                "job_id": job.id,
                "job_type": "comparison_inference",
                "model_version": resolved_model,
                "requested_model": requested_model_version,
                "resolved_model": resolved_model,
                "study_uid": study_uid,
                "series_uid": series_uid,
                "prior_study_uid": prior_study_uid,
                "prior_series_uid": prior_series_uid,
                "time_delta_days": time_delta_days,
                **(metadata or {}),
            },
            source="worker",
        )
        db.commit()

        publish_report_status(report_id, {"aiStatus": "idle"})

        return {
            "summary": summary,
            "confidence": confidence,
            "model_version": resolved_model,
            "completed_at": format_datetime(completed_at),
        }
    except Exception as exc:
        _handle_inference_failure(
            db,
            task_fn=run_comparison_inference_job,
            payload=payload,
            job_id=job_id,
            exc=exc,
            report_id=report_id,
            study_id=study_id,
            requested_by=requested_by,
            failed_event_type="inference_comparison_failed",
            failed_metadata={
                "job_type": "comparison_inference",
                "study_uid": study_uid,
                "series_uid": series_uid,
                "prior_study_uid": prior_study_uid,
                "prior_series_uid": prior_series_uid,
            },
        )
        raise
    finally:
        db.close()


class PermanentSegmentationError(RuntimeError):
    """Another attempt would fail the same way."""


# A restart of the segmenter should not cost an attempt.
_SEGMENTER_UNREACHABLE_AFTER_S = 120.0


def _wait_for_segmentation(db: Session, job_id: str, timeout_s: float) -> dict[str, Any] | None:
    """Follow the segmenter until the job is over and return its manifest.

    None if the job was deleted meanwhile. ``updated_at`` is a sign of life with
    every round, see ``SegmentationService.fail_if_lost``.
    """
    poll_interval = float(os.getenv("SEGMENTATION_POLL_INTERVAL", "3"))
    deadline = time.monotonic() + timeout_s
    last_contact = time.monotonic()
    while time.monotonic() < deadline:
        time.sleep(poll_interval)
        try:
            state = get_job_status(job_id)
        except httpx.HTTPError as exc:
            is_answer = isinstance(exc, httpx.HTTPStatusError) and exc.response.status_code < 500
            if is_answer or time.monotonic() - last_contact > _SEGMENTER_UNREACHABLE_AFTER_S:
                raise
            logger.warning("Segmenter did not answer for %s: %s", job_id, exc)
            continue
        last_contact = time.monotonic()

        db.expire_all()
        job = db.get(SegmentationJob, job_id)
        if job is None:
            return None
        status = str(state.get("status") or "running")
        if status == "failed":
            error = state.get("error") or "Segmenter reported failure"
            raise (
                RuntimeError(error) if state.get("retryable") else PermanentSegmentationError(error)
            )
        if status == "done":
            return state.get("manifest") or {}
        job.progress = float(state.get("progress") or 0.0)
        job.updated_at = utc_now()
        db.commit()
    raise PermanentSegmentationError(
        f"Not finished after {timeout_s / 60:.0f} minutes. "
        "SEGMENTATION_JOB_TIMEOUT sets how long a segmentation may take."
    )


def run_segmentation_job(payload: dict[str, Any]) -> dict[str, Any]:
    """Drive a segmentation job: call the segmenter, poll, persist the manifest."""
    job_id = payload["job_id"]
    study_uid = payload["study_uid"]
    series_uid = payload["series_uid"]
    preset = payload.get("preset", "bone")
    requested_by = payload.get("requested_by") or "system"

    db = SessionLocal()
    try:
        job = db.get(SegmentationJob, job_id)
        if not job:
            logger.warning("Segmentation row for %s missing; aborting", job_id)
            return {"status": "missing"}

        job.status = "started"
        job.updated_at = utc_now()
        job.error_message = None
        db.commit()

        add_audit_event(
            db,
            event_type="segmentation_started",
            actor_id=requested_by,
            study_id=study_uid,
            metadata={"job_id": job_id, "preset": preset, "series_uid": series_uid},
            source="worker",
        )
        db.commit()

        # Sent again after a lost contact, it picks up the running calculation.
        submit_segmentation(
            job_id=job_id,
            study_uid=study_uid,
            series_uid=series_uid,
            preset=preset,
        )
        manifest = _wait_for_segmentation(db, job_id, segmentation_timeout())
        if manifest is None:
            cancel_segmentation(job_id)
            return {"status": "deleted"}

        completed_at = utc_now()
        job.status = "finished"
        job.progress = 1.0
        job.manifest_json = manifest
        job.updated_at = completed_at
        db.commit()

        add_audit_event(
            db,
            event_type="segmentation_completed",
            actor_id=requested_by,
            study_id=study_uid,
            metadata={
                "job_id": job_id,
                "preset": preset,
                "series_uid": series_uid,
                "label_count": len(manifest.get("labels", [])),
            },
            source="worker",
        )
        db.commit()

        return {"status": "finished", "manifest": manifest}
    except Exception as exc:
        is_permanent = isinstance(exc, PermanentSegmentationError)
        if is_permanent:
            cancel_segmentation(job_id)
        _handle_segmentation_failure(
            db,
            payload=payload,
            job_id=job_id,
            exc=exc,
            study_uid=study_uid,
            series_uid=series_uid,
            preset=preset,
            requested_by=requested_by,
            is_permanent=is_permanent,
        )
        if is_permanent:
            # Raising would make RQ try again.
            return {"status": "failed"}
        raise
    finally:
        db.close()


def embed_guideline(guideline_id: str) -> None:
    """Compute and persist a vector embedding for *guideline_id*.

    Called as an RQ background job whenever a guideline is created or updated.
    Sets embedding_status to 'done', 'skip' (no service configured), or 'failed'.
    Also populates the native pgvector column when running on PostgreSQL.
    """
    from sqlalchemy import text as sa_text

    from .db import DATABASE_URL
    from .models import Guideline
    from .utils.embedding import embed_text

    db = SessionLocal()
    try:
        guideline = db.get(Guideline, guideline_id)
        if not guideline:
            logger.warning("embed_guideline: guideline %s not found", guideline_id)
            return

        content = "\n".join(
            part for part in [guideline.title, guideline.body, guideline.keywords] if part
        )
        vec = embed_text(content)
        guideline.embedding_vec = vec
        guideline.embedding_status = "done" if vec is not None else "skip"
        db.commit()

        if vec is not None and DATABASE_URL.startswith("postgresql"):
            db.execute(
                sa_text("UPDATE guidelines SET embedding = CAST(:vec AS vector) WHERE id = :id"),
                {"vec": str(vec), "id": guideline_id},
            )
            db.commit()

        logger.info("embed_guideline: %s → status=%s", guideline_id, guideline.embedding_status)
    except Exception:
        logger.exception("embed_guideline failed for %s", guideline_id)
        try:
            g = db.get(Guideline, guideline_id)
            if g:
                g.embedding_status = "failed"
                db.commit()
        except Exception:
            pass
    finally:
        db.close()
