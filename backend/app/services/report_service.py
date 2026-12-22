"""Report data-access, creation and serialization logic.

Centralizes the report read/create/serialize operations that previously lived
as free functions in ``app.api.reports``. HTTP concerns (status codes, ETag
headers, WebSocket broadcasts) remain in the route handlers, which delegate the
data work to this service.
"""

from __future__ import annotations

import builtins
import hashlib
import json
import uuid
from collections.abc import Iterable

from sqlalchemy.orm import Session

from ..audit import add_audit_event
from ..models import InferenceJob, Report, ReportAddendum, ReportRevision, ReportView, User
from ..schemas import (
    ReportAddendumRequest,
    ReportAddendumResponse,
    ReportCreateRequest,
    ReportFinalizeRequest,
    ReportResponse,
    ReportUpdateRequest,
)
from ..utils.time import utc_now
from .critical_finding_service import CriticalFindingService
from .exceptions import ConflictError, NotFoundError, ValidationError
from .qa_service import QAService
from .report_lock import is_final, load_for_write


class ReportService:
    def __init__(self, db: Session, user: User | None = None) -> None:
        """``user`` is whoever is logged in; None only with AUTH_REQUIRED=false."""
        self.db = db
        self.user = user

    # ------------------------------------------------------------------
    # Inference-job lookups
    # ------------------------------------------------------------------
    def get_latest_inference_job(self, report_id: str | None) -> InferenceJob | None:
        if not report_id:
            return None
        return (
            self.db.query(InferenceJob)
            .filter(InferenceJob.report_id == report_id)
            .order_by(InferenceJob.queued_at.desc())
            .first()
        )

    def get_latest_inference_jobs(self, report_ids: list[str]) -> dict[str, InferenceJob]:
        """Return the most recent InferenceJob per report id in a single query.

        Avoids the N+1 pattern of one query per row when serializing lists.
        """
        if not report_ids:
            return {}
        jobs = (
            self.db.query(InferenceJob)
            .filter(InferenceJob.report_id.in_(report_ids))
            .order_by(InferenceJob.queued_at.desc())
            .all()
        )
        latest: dict[str, InferenceJob] = {}
        for job in jobs:
            # Rows arrive newest-first, so the first one seen per report wins.
            if job.report_id and job.report_id not in latest:
                latest[job.report_id] = job
        return latest

    # ------------------------------------------------------------------
    # Serialization
    # ------------------------------------------------------------------
    @staticmethod
    def serialize(
        report: Report,
        inference_job: InferenceJob | None = None,
        addenda: Iterable[ReportAddendum] = (),
        viewed_version: str | None = None,
    ) -> ReportResponse:
        return ReportResponse(
            id=report.id,
            study_id=report.study_id,
            patient_id=report.patient_id,
            status=report.status,
            findings_text=report.findings_text,
            impression_text=report.impression_text,
            created_at=report.created_at,
            updated_at=report.updated_at,
            approved_at=report.approved_at,
            approved_by=report.approved_by,
            qa_status=report.qa_status,
            qa_warnings=report.qa_warnings or [],
            structured_data=getattr(report, "structured_data", None),
            inference_status=inference_job.status if inference_job else None,
            inference_summary=inference_job.summary_text if inference_job else None,
            inference_confidence=inference_job.confidence if inference_job else None,
            inference_model_version=inference_job.model_version if inference_job else None,
            inference_job_id=inference_job.id if inference_job else None,
            inference_completed_at=inference_job.completed_at if inference_job else None,
            version=ReportService.compute_etag(report),
            viewed_version=viewed_version,
            addenda=[ReportService.serialize_addendum(a) for a in addenda],
        )

    @staticmethod
    def serialize_addendum(addendum: ReportAddendum) -> ReportAddendumResponse:
        return ReportAddendumResponse(
            id=addendum.id,
            report_id=addendum.report_id,
            text=addendum.text,
            author_name=addendum.author_name,
            created_at=addendum.created_at,
        )

    def serialize_one(self, report: Report) -> ReportResponse:
        """Serialize a single report with its latest inference job and addenda."""
        return self.serialize_many([report])[0]

    def serialize_many(self, reports: list[Report]) -> list[ReportResponse]:
        """Serialize a list of reports, batch-loading what belongs to them."""
        ids = [r.id for r in reports]
        latest = self.get_latest_inference_jobs(ids)
        addenda = self.get_addenda(ids)
        viewed = self.get_viewed_versions(ids)
        return [
            self.serialize(r, latest.get(r.id), addenda.get(r.id, ()), viewed.get(r.id))
            for r in reports
        ]

    @staticmethod
    def compute_etag(report: Report) -> str:
        """Identify the report's text, for ``If-Match`` on save and sign-off.

        Hashes the content instead of ``updated_at``, which also moves for QA
        runs, dictation and queued AI jobs. A user would otherwise be told that
        someone else had changed a report nobody touched.
        """
        content = json.dumps(
            [report.findings_text, report.impression_text, report.structured_data],
            sort_keys=True,
        )
        return hashlib.sha256(content.encode()).hexdigest()[:16]

    def _check_version(self, report: Report, if_match: str | None) -> None:
        if if_match and if_match.strip('" ') != self.compute_etag(report):
            raise ConflictError("Report was modified by another user")

    # ------------------------------------------------------------------
    # Queries
    # ------------------------------------------------------------------
    def get(self, report_id: str) -> Report | None:
        return self.db.get(Report, report_id)

    def list(self, *, status: str | None = None, limit: int = 50, offset: int = 0) -> list[Report]:
        query = self.db.query(Report)
        if status:
            query = query.filter(Report.status == status)
        return query.order_by(Report.created_at.desc()).offset(offset).limit(limit).all()

    # ``list`` above shadows the builtin for every annotation that follows it in
    # this class body, so the return type here has to name the builtin outright.
    def list_by_patient(
        self, patient_id: str, *, limit: int = 20, offset: int = 0
    ) -> builtins.list[Report]:
        return (
            self.db.query(Report)
            .filter(Report.patient_id == patient_id)
            .order_by(Report.created_at.desc())
            .offset(offset)
            .limit(limit)
            .all()
        )

    def get_addenda(
        self, report_ids: builtins.list[str]
    ) -> dict[str, builtins.list[ReportAddendum]]:
        """Addenda per report id, oldest first."""
        grouped: dict[str, builtins.list[ReportAddendum]] = {}
        if report_ids:
            for addendum in (
                self.db.query(ReportAddendum)
                .filter(ReportAddendum.report_id.in_(report_ids))
                .order_by(ReportAddendum.created_at, ReportAddendum.id)
            ):
                grouped.setdefault(addendum.report_id, []).append(addendum)
        return grouped

    def get_viewed_versions(self, report_ids: builtins.list[str]) -> dict[str, str]:
        """The version the logged-in user had open last, per report id."""
        if self.user is None or not report_ids:
            return {}
        views = self.db.query(ReportView).filter(
            ReportView.user_id == self.user.id, ReportView.report_id.in_(report_ids)
        )
        return {view.report_id: view.version for view in views}

    def _get_view(self, report_id: str) -> ReportView | None:
        if self.user is None:
            return None
        return self.db.get(ReportView, (report_id, self.user.id))

    # ------------------------------------------------------------------
    # Mutations
    # ------------------------------------------------------------------
    def record_view(self, report_id: str, version: str) -> None:
        """Note that the logged-in user has this version of the text on screen.

        Signing requires it. An outdated version is not noted: a late request
        must not hide that the user has seen the current one since.
        """
        # Under the report's lock, so that two requests cannot both insert.
        report = load_for_write(self.db, report_id)
        if not report:
            raise NotFoundError(f"Report {report_id} not found")
        if self.user is not None and version == self.compute_etag(report):
            view = self._get_view(report_id)
            if view is None:
                view = ReportView(report_id=report_id, user_id=self.user.id)
                self.db.add(view)
            view.version = version
            view.viewed_at = utc_now()
        self.db.commit()

    def create(self, payload: ReportCreateRequest) -> Report:
        report_id = payload.report_id or str(uuid.uuid4())
        now = utc_now()

        report = Report(
            id=report_id,
            study_id=payload.study_id,
            patient_id=payload.patient_id,
            status=payload.status or "pending",
            findings_text=payload.findings_text or "",
            impression_text=payload.impression_text or "",
            created_at=now,
            updated_at=now,
            qa_status="pending",
            qa_warnings=[],
        )

        self.db.add(report)
        add_audit_event(
            self.db,
            event_type="report_created",
            actor_id=self.user.id if self.user is not None else "system",
            report_id=report_id,
            study_id=payload.study_id,
            metadata={"status": report.status},
            timestamp=now,
            source="api",
        )
        self.db.commit()
        self.db.refresh(report)
        return report

    def update(
        self,
        report_id: str,
        payload: ReportUpdateRequest,
        *,
        actor_id: str | None,
        if_match: str | None = None,
    ) -> tuple[Report, bool, str | None]:
        """Apply a partial update, recording a revision snapshot and audit event.

        Returns the updated report along with whether a status broadcast is
        warranted and the report's (possibly unchanged) qa_status, mirroring
        what the WebSocket route handler needs without depending on FastAPI.
        """
        report = self._load_editable(report_id)
        try:
            self._check_version(report, if_match)
        except ConflictError:
            # A retry after a lost response finds its own text already saved.
            if self._already_applied(report, payload):
                return report, False, None
            raise

        old_version = self.compute_etag(report)
        old_findings = report.findings_text
        old_impression = report.impression_text

        updated_fields: list[str] = []
        if payload.findings_text is not None:
            report.findings_text = payload.findings_text
            updated_fields.append("findings_text")
        if payload.impression_text is not None:
            report.impression_text = payload.impression_text
            updated_fields.append("impression_text")
        if payload.status is not None:
            report.status = payload.status
            updated_fields.append("status")
        if payload.structured_data is not None:
            report.structured_data = payload.structured_data
            updated_fields.append("structured_data")

        should_broadcast = False
        qa_status: str | None = None
        if updated_fields:
            now = utc_now()

            revision = ReportRevision(
                report_id=report_id,
                findings_text=old_findings,
                impression_text=old_impression,
                changed_by=actor_id,
                changed_at=now,
            )
            self.db.add(revision)

            view = self._get_view(report_id)
            if view is not None and view.version == old_version:
                # Whoever knew the old text and wrote the change knows the new one.
                view.version = self.compute_etag(report)
                view.viewed_at = now

            report.updated_at = now
            if (old_findings, old_impression) != (report.findings_text, report.impression_text):
                # The last verdict was about the previous text.
                report.qa_status = "pending"
                report.qa_warnings = []
            if payload.status is None and report.status in {"pending", "in_progress"}:
                report.status = "draft"

            event_type = "report_updated"
            if "findings_text" in updated_fields:
                event_type = "findings_saved"
            elif "impression_text" in updated_fields:
                event_type = "report_amended"

            add_audit_event(
                self.db,
                event_type=event_type,
                actor_id=actor_id,
                report_id=report_id,
                study_id=report.study_id,
                metadata={"updated_fields": updated_fields},
                timestamp=now,
                source="api",
            )
            self.db.commit()
            self.db.refresh(report)

            if payload.status is None and report.status in {"draft", "pending", "in_progress"}:
                should_broadcast = True
                qa_status = report.qa_status

        return report, should_broadcast, qa_status

    def _load_editable(self, report_id: str) -> Report:
        """Load and lock a report whose text may still change."""
        report = load_for_write(self.db, report_id)
        if not report:
            raise NotFoundError(f"Report {report_id} not found")
        if is_final(report):
            raise ConflictError("Report is finalized; add an addendum instead")
        return report

    @staticmethod
    def _already_applied(report: Report, payload: ReportUpdateRequest) -> bool:
        return all(
            getattr(report, field) == value
            for field, value in payload.model_dump(
                include={"findings_text", "impression_text", "structured_data", "status"},
                exclude_none=True,
            ).items()
        )

    def _signer(self, claimed_name: str | None) -> str:
        """The session decides who signs; a claimed name counts only without one."""
        name = self.user.username if self.user is not None else (claimed_name or "").strip()
        if not name:
            raise ValidationError("A signer is required", status_code=422)
        return name

    def finalize(
        self,
        report_id: str,
        payload: ReportFinalizeRequest,
        *,
        if_match: str | None = None,
    ) -> Report:
        """Sign the stored text. From here on it can only gain addenda.

        QA runs here on that text. A verdict from an earlier run says nothing,
        because the client chooses what it sends to ``/qa-check``.

        Critical findings in the text must have been acknowledged.

        The signer must have had this version open. Without a login there is
        nobody to ask that of.
        """
        report = self._load_editable(report_id)
        self._check_version(report, if_match)
        signer = self._signer(payload.approved_by or payload.signature)
        actor_id = self.user.id if self.user is not None else signer
        view = self._get_view(report_id)
        if self.user is not None and (view is None or view.version != self.compute_etag(report)):
            raise ConflictError("Open the report in its current version before signing it")

        qa_service = QAService(self.db)
        qa = qa_service.check(report.findings_text, report.impression_text)
        now = utc_now()
        qa_service.record(
            qa,
            report=report,
            report_id=report_id,
            findings_text=report.findings_text,
            impression_text=report.impression_text,
            timestamp=now,
            actor_id=actor_id,
        )
        missing = [
            label
            for label, text in (
                ("Findings fehlen", report.findings_text),
                ("Impression fehlt", report.impression_text),
            )
            if not (text or "").strip()
        ]
        critical = CriticalFindingService(self.db)
        critical.sync(report)
        unacknowledged = [
            f"Kritischer Befund nicht bestätigt: {alert.finding_type}"
            for alert in critical.list_for_report(report_id)
            if alert.acknowledged_at is None
        ]
        problems = list(dict.fromkeys([*missing, *qa.failures, *unacknowledged]))
        if problems:
            # Keep the verdict and the alerts: they tell the user what to do.
            self.db.commit()
            raise ValidationError(
                f"Report cannot be finalized: {'; '.join(problems)}", status_code=422
            )

        report.status = "finalized"
        report.approved_at = now
        report.approved_by = signer
        report.updated_at = now

        add_audit_event(
            self.db,
            event_type="report_approved",
            actor_id=actor_id,
            report_id=report_id,
            study_id=report.study_id,
            metadata={
                "signature": signer,
                "content_version": self.compute_etag(report),
                "viewed_at": view.viewed_at.isoformat() if view is not None else None,
            },
            timestamp=now,
            source="api",
        )
        self.db.commit()
        self.db.refresh(report)
        return report

    def add_addendum(self, report_id: str, payload: ReportAddendumRequest) -> Report:
        """Append a signed supplement to a finalized report."""
        report = load_for_write(self.db, report_id)
        if not report:
            raise NotFoundError(f"Report {report_id} not found")
        if not is_final(report):
            raise ConflictError("Report is not finalized; edit it instead")
        author = self._signer(payload.author)

        now = utc_now()
        addendum = ReportAddendum(
            id=str(uuid.uuid4()),
            report_id=report_id,
            text=payload.text,
            author_id=self.user.id if self.user is not None else None,
            author_name=author,
            created_at=now,
        )
        self.db.add(addendum)
        report.updated_at = now
        add_audit_event(
            self.db,
            event_type="report_addendum_added",
            actor_id=self.user.id if self.user is not None else author,
            report_id=report_id,
            study_id=report.study_id,
            metadata={"addendum_id": addendum.id, "signature": author},
            timestamp=now,
            source="api",
        )
        self.db.commit()
        self.db.refresh(report)
        return report
