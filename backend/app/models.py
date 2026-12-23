import uuid
from datetime import datetime

from sqlalchemy import JSON, Boolean, Float, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base
from .utils.sqltypes import UTCDateTime


def _new_uuid() -> str:
    return str(uuid.uuid4())


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String, primary_key=True, default=_new_uuid)
    username: Mapped[str] = mapped_column(String, nullable=False, unique=True)
    password_hash: Mapped[str] = mapped_column(String, nullable=False)
    role: Mapped[str] = mapped_column(String, nullable=False, default="radiologist")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)


# "approved" is no longer written, but older rows may carry it.
FINAL_STATUSES = frozenset({"approved", "finalized"})


class Report(Base):
    __tablename__ = "reports"

    id: Mapped[str] = mapped_column(String, primary_key=True, default=_new_uuid)
    study_id: Mapped[str] = mapped_column(String, nullable=False, index=True)
    patient_id: Mapped[str] = mapped_column(String, nullable=False, index=True)
    status: Mapped[str] = mapped_column(String, nullable=False, default="pending", index=True)
    findings_text: Mapped[str] = mapped_column(Text, nullable=False, default="")
    impression_text: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    approved_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    approved_by: Mapped[str | None] = mapped_column(String, nullable=True)
    qa_status: Mapped[str] = mapped_column(String, nullable=False, default="pending")
    qa_warnings: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    # Structured data from field-based reporting templates (JSON key-value pairs)
    structured_data: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    # Orthanc URL of the archived DICOM SR object (set after successful STOW-RS store)
    dicom_sr_orthanc_url: Mapped[str | None] = mapped_column(String, nullable=True)


class ReportRevision(Base):
    __tablename__ = "report_revisions"

    id: Mapped[str] = mapped_column(String, primary_key=True, default=_new_uuid)
    report_id: Mapped[str] = mapped_column(String, nullable=False, index=True)
    findings_text: Mapped[str] = mapped_column(Text, nullable=False, default="")
    impression_text: Mapped[str] = mapped_column(Text, nullable=False, default="")
    changed_by: Mapped[str | None] = mapped_column(String, nullable=True)
    changed_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    change_reason: Mapped[str | None] = mapped_column(String, nullable=True)


class ReportAddendum(Base):
    """A signed supplement to a finalized report, whose own text never changes."""

    __tablename__ = "report_addenda"

    id: Mapped[str] = mapped_column(String, primary_key=True, default=_new_uuid)
    report_id: Mapped[str] = mapped_column(String, nullable=False, index=True)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    author_id: Mapped[str | None] = mapped_column(String, nullable=True)
    # The name as signed: a later rename of the account must not change it.
    author_name: Mapped[str] = mapped_column(String, nullable=False)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)


class ReportView(Base):
    """The version of a report's text that a user had open last."""

    __tablename__ = "report_views"

    report_id: Mapped[str] = mapped_column(String, primary_key=True)
    user_id: Mapped[str] = mapped_column(String, primary_key=True)
    version: Mapped[str] = mapped_column(String, nullable=False)
    viewed_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)


class ReportComparison(Base):
    """Persisted current-study ↔ prior-study pairing for longitudinal context."""

    __tablename__ = "report_comparisons"

    id: Mapped[str] = mapped_column(String, primary_key=True, default=_new_uuid)
    current_report_id: Mapped[str] = mapped_column(String, nullable=False, index=True)
    prior_study_uid: Mapped[str] = mapped_column(String, nullable=False)
    prior_series_uid: Mapped[str | None] = mapped_column(String, nullable=True)
    time_delta_days: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)


class QACheckResult(Base):
    __tablename__ = "qa_results"

    id: Mapped[str] = mapped_column(String, primary_key=True, default=_new_uuid)
    report_id: Mapped[str] = mapped_column(String, nullable=False)
    status: Mapped[str] = mapped_column(String, nullable=False)
    checks: Mapped[list[dict]] = mapped_column(JSON, nullable=False, default=list)
    warnings: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    failures: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    quality_score: Mapped[float | None] = mapped_column(nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)


class QARule(Base):
    __tablename__ = "qa_rules"

    id: Mapped[str] = mapped_column(String, primary_key=True, default=_new_uuid)
    name: Mapped[str] = mapped_column(String, nullable=False)
    rule_type: Mapped[str] = mapped_column(String, nullable=False)
    config_json: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    severity: Mapped[str] = mapped_column(String, nullable=False, default="warn")
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)


class AuditEvent(Base):
    """Append-only log entry, tamper-evident via a SHA-256 hash chain.

    ``seq``/``prev_hash``/``event_hash`` link each row to its predecessor
    (see ``app.audit.add_audit_event`` / ``verify_audit_chain``): editing or
    deleting a row after the fact breaks the chain for every row after it.
    """

    __tablename__ = "audit_events"

    id: Mapped[str] = mapped_column(String, primary_key=True, default=_new_uuid)
    seq: Mapped[int] = mapped_column(Integer, nullable=False, unique=True, index=True)
    event_type: Mapped[str] = mapped_column(String, nullable=False)
    actor_id: Mapped[str | None] = mapped_column(String, nullable=True, index=True)
    report_id: Mapped[str | None] = mapped_column(String, nullable=True, index=True)
    study_id: Mapped[str | None] = mapped_column(String, nullable=True, index=True)
    timestamp: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, index=True)
    metadata_json: Mapped[dict | None] = mapped_column("metadata", JSON, nullable=True)
    prev_hash: Mapped[str | None] = mapped_column(String, nullable=True)
    event_hash: Mapped[str] = mapped_column(String, nullable=False)


class InferenceJob(Base):
    __tablename__ = "inference_jobs"

    id: Mapped[str] = mapped_column(String, primary_key=True)
    report_id: Mapped[str | None] = mapped_column(String, nullable=True)
    study_id: Mapped[str | None] = mapped_column(String, nullable=True)
    status: Mapped[str] = mapped_column(String, nullable=False)
    model_version: Mapped[str] = mapped_column(String, nullable=False)
    input_hash: Mapped[str | None] = mapped_column(String, nullable=True)
    summary_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    queued_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    started_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    metadata_json: Mapped[dict | None] = mapped_column("metadata", JSON, nullable=True)


class SegmentationJob(Base):
    """3D segmentation jobs that produce per-tissue masks + meshes."""

    __tablename__ = "segmentation_jobs"

    id: Mapped[str] = mapped_column(String, primary_key=True)
    study_uid: Mapped[str] = mapped_column(String, nullable=False, index=True)
    series_uid: Mapped[str] = mapped_column(String, nullable=False, index=True)
    preset: Mapped[str] = mapped_column(String, nullable=False)
    status: Mapped[str] = mapped_column(String, nullable=False, default="queued")
    progress: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    manifest_json: Mapped[dict | None] = mapped_column("manifest", JSON, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by: Mapped[str | None] = mapped_column(String, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    updated_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    data_dir: Mapped[str | None] = mapped_column(String, nullable=True)
    # Orthanc URL of the archived DICOM SEG object (set after a successful
    # POST /api/v1/segmentation/jobs/{id}/push-to-pacs).
    dicom_seg_orthanc_url: Mapped[str | None] = mapped_column(String, nullable=True)


class CriticalFindingAlert(Base):
    """Tracks critical/urgent findings that require immediate communication."""

    __tablename__ = "critical_finding_alerts"

    id: Mapped[str] = mapped_column(String, primary_key=True, default=_new_uuid)
    report_id: Mapped[str] = mapped_column(String, nullable=False, index=True)
    finding_type: Mapped[str] = mapped_column(String, nullable=False)
    severity: Mapped[str] = mapped_column(String, nullable=False, default="critical")
    matched_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    notified_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    acknowledged_by: Mapped[str | None] = mapped_column(String, nullable=True)
    acknowledged_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)


class PeerReview(Base):
    """Peer review / second opinion requests for reports."""

    __tablename__ = "peer_reviews"

    id: Mapped[str] = mapped_column(String, primary_key=True, default=_new_uuid)
    report_id: Mapped[str] = mapped_column(String, nullable=False, index=True)
    requested_by: Mapped[str] = mapped_column(String, nullable=False)
    assigned_to: Mapped[str | None] = mapped_column(String, nullable=True)
    comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    review_comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String, nullable=False, default="requested")
    decision: Mapped[str | None] = mapped_column(String, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    completed_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)


class DriftSnapshot(Base):
    __tablename__ = "drift_snapshots"

    id: Mapped[str] = mapped_column(String, primary_key=True, default=_new_uuid)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    window_days: Mapped[int] = mapped_column(Integer, nullable=False)
    baseline_days: Mapped[int] = mapped_column(Integer, nullable=False)
    payload: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)


class PromptTemplate(Base):
    __tablename__ = "prompt_templates"

    id: Mapped[str] = mapped_column(String, primary_key=True, default=_new_uuid)
    prompt_type: Mapped[str] = mapped_column(String, nullable=False)
    name: Mapped[str] = mapped_column(String, nullable=False)
    template_text: Mapped[str] = mapped_column(Text, nullable=False)
    variables: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_by: Mapped[str | None] = mapped_column(String, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    # JSON Schema for structured reporting fields (optional)
    fields_schema: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    # Modality filter (e.g. "CT", "MR", "CR") for template selection
    modality: Mapped[str | None] = mapped_column(String, nullable=True)
    # Body region filter (e.g. "Thorax", "Abdomen", "Head")
    body_region: Mapped[str | None] = mapped_column(String, nullable=True)


class Guideline(Base):
    """Institutional guidelines and imaging standards for radiologists.

    Supports semantic search via vector embeddings (when EMBEDDING_BASE_URL is
    configured) and falls back to ILIKE search on both PostgreSQL and SQLite.
    """

    __tablename__ = "guidelines"

    id: Mapped[str] = mapped_column(String, primary_key=True, default=_new_uuid)
    title: Mapped[str] = mapped_column(String, nullable=False)
    category: Mapped[str] = mapped_column(String, nullable=False, default="general")
    body: Mapped[str] = mapped_column(Text, nullable=False, default="")
    source: Mapped[str | None] = mapped_column(String, nullable=True)
    # Comma-separated tags/keywords for FTS boosting
    keywords: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    # Semantic embedding stored as JSON list[float].  Populated by embed_guideline task.
    embedding_vec: Mapped[list[float] | None] = mapped_column(JSON, nullable=True)
    # pending | done | failed | skip  (skip = no EMBEDDING_BASE_URL configured)
    embedding_status: Mapped[str] = mapped_column(String, nullable=False, default="pending")


class Annotation(Base):
    """Training annotations for Radiolyze Fine-Tuning."""

    __tablename__ = "annotations"

    id: Mapped[str] = mapped_column(String, primary_key=True, default=_new_uuid)
    study_id: Mapped[str] = mapped_column(String, nullable=False, index=True)
    series_id: Mapped[str] = mapped_column(String, nullable=False, index=True)
    instance_id: Mapped[str] = mapped_column(String, nullable=False)
    frame_index: Mapped[int] = mapped_column(Integer, nullable=False)

    # Tool and geometry
    tool_type: Mapped[str] = mapped_column(String, nullable=False)
    geometry_json: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)

    # Classification
    label: Mapped[str] = mapped_column(String, nullable=False)
    category: Mapped[str | None] = mapped_column(String, nullable=True)
    severity: Mapped[str | None] = mapped_column(String, nullable=True)
    confidence: Mapped[float | None] = mapped_column(Float, nullable=True)

    # Metadata
    created_by: Mapped[str] = mapped_column(String, nullable=False)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    updated_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    verified_by: Mapped[str | None] = mapped_column(String, nullable=True)
    verified_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    # DICOM context
    anatomical_region: Mapped[str | None] = mapped_column(String, nullable=True)
    laterality: Mapped[str | None] = mapped_column(String, nullable=True)

    # Cornerstone reference
    cornerstone_annotation_uid: Mapped[str | None] = mapped_column(String, nullable=True)
