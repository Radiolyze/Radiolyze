"""Segmentation job creation and segmenter status reconciliation.

Encapsulates the business logic behind the segmentation endpoints: creating a
queued job (DB row + audit + RQ enqueue) and noticing that one got lost. Streaming,
path-safety and PACS push concerns remain in the route handlers.
"""

from __future__ import annotations

import os
import uuid
from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from ..audit import actor_id_of, add_audit_event
from ..models import SegmentationJob, User
from ..queue import default_retry, get_segmentation_queue, is_lost
from ..schemas_segmentation import SegmentationCreateRequest
from ..segmentation_client import segmentation_data_dir, segmentation_timeout
from ..tasks import run_segmentation_job
from ..utils.time import utc_now

# The row is written before the job is in the queue.
_QUEUE_GRACE = timedelta(minutes=1)
_LOST_AFTER = timedelta(minutes=20)


class SegmentationService:
    def __init__(self, db: Session) -> None:
        self.db = db

    @staticmethod
    def job_timeout() -> int:
        """When RQ stops the job. The task stops itself before, and says why."""
        return int(segmentation_timeout()) + 300

    @staticmethod
    def result_ttl() -> int:
        try:
            return int(os.getenv("SEGMENTATION_RESULT_TTL", "3600"))
        except ValueError:
            return 3600

    def create_job(
        self, payload: SegmentationCreateRequest, user: User | None
    ) -> tuple[str, datetime]:
        """Persist a queued job row + audit event and enqueue the worker task.

        Returns ``(job_id, queued_at)``.
        """
        job_id = str(uuid.uuid4())
        queued_at = utc_now()
        requested_by = actor_id_of(user, payload.requested_by) or "system"
        data_dir = str(segmentation_data_dir() / job_id)

        self.db.add(
            SegmentationJob(
                id=job_id,
                study_uid=payload.study_uid,
                series_uid=payload.series_uid,
                preset=payload.preset,
                status="queued",
                progress=0.0,
                created_by=requested_by,
                created_at=queued_at,
                updated_at=queued_at,
                data_dir=data_dir,
            )
        )

        add_audit_event(
            self.db,
            event_type="segmentation_queued",
            actor_id=requested_by,
            study_id=payload.study_uid,
            metadata={
                "job_id": job_id,
                "series_uid": payload.series_uid,
                "preset": payload.preset,
            },
            timestamp=queued_at,
            source="api",
        )
        self.db.commit()

        job_payload = {
            "job_id": job_id,
            "study_uid": payload.study_uid,
            "series_uid": payload.series_uid,
            "preset": payload.preset,
            "requested_by": requested_by,
        }
        queue = get_segmentation_queue()
        queue.enqueue(
            run_segmentation_job,
            job_payload,
            job_id=job_id,
            job_timeout=self.job_timeout(),
            result_ttl=self.result_ttl(),
            failure_ttl=self.result_ttl(),
            retry=default_retry(),
        )

        return job_id, queued_at

    def fail_if_lost(self, record: SegmentationJob) -> SegmentationJob:
        """Fail a job that nothing is working on any more.

        The worker reports every few seconds while a job runs. After a crash RQ
        gives the job to a worker again within about ten minutes.
        """
        silence = utc_now() - (record.updated_at or record.created_at)
        if record.status == "queued":
            is_over = silence > _QUEUE_GRACE and is_lost(record.id)
        else:
            is_over = record.status == "started" and silence > _LOST_AFTER
        if is_over:
            # It may have been picked up in this very moment.
            status = record.status
            self.db.refresh(record)
            is_over = record.status == status
        if is_over:
            record.status = "failed"
            record.error_message = "The segmentation was interrupted. Please start it again."
            record.updated_at = utc_now()
            self.db.commit()
        return record
