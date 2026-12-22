from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from .utils.sanitize import (
    MAX_COMMENT_LENGTH,
    MAX_FINDINGS_LENGTH,
    MAX_IMPRESSION_LENGTH,
    sanitize_medical_text,
)
from .utils.time import IsoDateTime


class ApiBaseModel(BaseModel):
    model_config = ConfigDict(populate_by_name=True)


# Maximum character lengths for report text fields
_MAX_FINDINGS_LENGTH = 50_000
_MAX_IMPRESSION_LENGTH = 20_000

# "finalized" is missing on purpose: only the finalize endpoint sets it.
_EDITABLE_REPORT_STATUSES = Literal["pending", "in_progress", "draft"]


class ReportCreateRequest(ApiBaseModel):
    study_id: str = Field(min_length=1, max_length=256)
    patient_id: str = Field(min_length=1, max_length=256)
    status: _EDITABLE_REPORT_STATUSES | None = "pending"
    findings_text: str | None = Field(default="", max_length=_MAX_FINDINGS_LENGTH)
    impression_text: str | None = Field(default="", max_length=_MAX_IMPRESSION_LENGTH)
    report_id: str | None = Field(default=None, max_length=256)

    @field_validator("findings_text", mode="before")
    @classmethod
    def sanitize_findings(cls, v: str | None) -> str | None:
        return sanitize_medical_text(v, MAX_FINDINGS_LENGTH)

    @field_validator("impression_text", mode="before")
    @classmethod
    def sanitize_impression(cls, v: str | None) -> str | None:
        return sanitize_medical_text(v, MAX_IMPRESSION_LENGTH)


class ReportFinalizeRequest(ApiBaseModel):
    """Names the signer only when there is no session (``AUTH_REQUIRED=false``).

    With a session, the signed-in user signs and both fields are ignored.
    """

    approved_by: str | None = Field(default=None, alias="approvedBy", max_length=256)
    signature: str | None = Field(default=None, max_length=256)


class ReportViewRequest(ApiBaseModel):
    version: str = Field(min_length=1, max_length=64)


class ReportAddendumRequest(ApiBaseModel):
    text: str
    # Like ``approvedBy`` above: only read when there is no session.
    author: str | None = Field(default=None, max_length=256)

    @field_validator("text", mode="before")
    @classmethod
    def sanitize_text(cls, v: str | None) -> str | None:
        return sanitize_medical_text(v, MAX_FINDINGS_LENGTH)

    @field_validator("text")
    @classmethod
    def require_text(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Addendum text must not be empty")
        return v


class ReportAddendumResponse(ApiBaseModel):
    id: str
    report_id: str
    text: str
    author_name: str
    created_at: IsoDateTime


class ReportUpdateRequest(ApiBaseModel):
    findings_text: str | None = None
    impression_text: str | None = None
    status: _EDITABLE_REPORT_STATUSES | None = None
    actor_id: str | None = Field(default=None, alias="actorId", max_length=256)
    structured_data: dict[str, Any] | None = Field(default=None, alias="structuredData")

    @field_validator("findings_text", mode="before")
    @classmethod
    def sanitize_findings(cls, v: str | None) -> str | None:
        return sanitize_medical_text(v, MAX_FINDINGS_LENGTH)

    @field_validator("impression_text", mode="before")
    @classmethod
    def sanitize_impression(cls, v: str | None) -> str | None:
        return sanitize_medical_text(v, MAX_IMPRESSION_LENGTH)


class ReportResponse(ApiBaseModel):
    id: str
    study_id: str
    patient_id: str
    status: str
    findings_text: str
    impression_text: str
    created_at: IsoDateTime
    updated_at: IsoDateTime
    approved_at: IsoDateTime | None = None
    approved_by: str | None = None
    qa_status: str
    qa_warnings: list[str]
    # Response-only, so the alias is needed for output but never for input:
    # ``serialization_alias`` keeps the wire name ``structuredData`` while
    # leaving the field constructible under its own name, which a plain
    # ``alias`` does not (the synthesized __init__ takes the alias instead).
    structured_data: dict[str, Any] | None = Field(
        default=None, serialization_alias="structuredData"
    )
    inference_status: str | None = None
    inference_summary: str | None = None
    inference_confidence: float | None = None
    inference_model_version: str | None = None
    inference_job_id: str | None = None
    inference_completed_at: IsoDateTime | None = None
    # Send back as ``If-Match`` to save or sign exactly the text shown.
    version: str
    # What the logged-in user had open last; they can sign only this version.
    viewed_version: str | None = None
    addenda: list[ReportAddendumResponse] = Field(default_factory=list)


class ASRResponse(ApiBaseModel):
    text: str
    confidence: float
    timestamp: IsoDateTime


class ImpressionRequest(ApiBaseModel):
    report_id: str | None = None
    findings_text: str | None = None
    image_urls: list[str] | None = None
    image_paths: list[str] | None = None


class ImpressionResponse(ApiBaseModel):
    text: str
    confidence: float
    model: str
    generated_at: IsoDateTime
    metadata: dict[str, Any] | None = None


class QACheckRequest(ApiBaseModel):
    report_id: str | None = None
    findings_text: str | None = None
    impression_text: str | None = None


class QACheck(ApiBaseModel):
    id: str
    name: str
    status: Literal["pass", "warn", "fail"]
    message: str | None = None


class QAResponse(ApiBaseModel):
    passes: bool
    failures: list[str]
    warnings: list[str]
    quality_score: float | None = None
    checks: list[QACheck]


class ImageRef(ApiBaseModel):
    study_id: str
    series_id: str
    instance_id: str
    frame_index: int
    stack_index: int
    wado_url: str
    image_id: str | None = None
    study_date: str | None = None
    time_delta_days: int | None = None
    series_description: str | None = None
    series_modality: str | None = None
    role: Literal["current", "prior"] | None = None
    pixel_spacing: list[float] | None = None
    slice_thickness: float | None = None
    spacing_between_slices: float | None = None
    image_orientation: list[float] | None = None
    image_position: list[float] | None = None
    instance_number: int | None = None


class InferenceQueueRequest(ApiBaseModel):
    report_id: str | None = None
    study_id: str | None = None
    findings_text: str | None = None
    image_urls: list[str] | None = None
    image_paths: list[str] | None = None
    image_refs: list[ImageRef] | None = None
    requested_by: str | None = None
    model_version: str | None = None


class InferenceQueueResponse(ApiBaseModel):
    job_id: str
    status: str
    queued_at: IsoDateTime
    report_id: str | None = None
    study_id: str | None = None
    model_version: str


class InferenceStatusResponse(ApiBaseModel):
    job_id: str
    status: str
    queued_at: IsoDateTime | None = None
    started_at: IsoDateTime | None = None
    ended_at: IsoDateTime | None = None
    result: dict[str, Any] | None = None
    error: str | None = None


class LocalizeRequest(ApiBaseModel):
    """Request for on-demand single-frame localization (bounding-box findings)."""

    report_id: str | None = None
    study_id: str | None = None
    image_ref: ImageRef
    requested_by: str | None = None
    model_version: str | None = None
    mode: Literal["cxr_finding", "cxr_anatomy"] | None = None


class VolumeInferenceRequest(ApiBaseModel):
    """Server-side 3D inference: segmenter renders a CT/MR series to MedGemma slices."""

    report_id: str | None = None
    study_id: str | None = None
    study_uid: str = Field(min_length=1, max_length=128)
    series_uid: str = Field(min_length=1, max_length=128)
    findings_text: str | None = None
    max_slices: int | None = Field(default=None, ge=1, le=85)
    window_preset: Literal["auto", "lung", "mediastinum", "bone", "abdomen", "mr"] | None = None
    strategy: Literal["uniform", "central"] | None = None
    requested_by: str | None = None
    model_version: str | None = None


class ComparisonInferenceRequest(ApiBaseModel):
    """Longitudinal comparison: current vs. prior series rendered via segmenter."""

    report_id: str | None = None
    study_id: str | None = None
    study_uid: str = Field(min_length=1, max_length=128)
    series_uid: str = Field(min_length=1, max_length=128)
    prior_study_uid: str = Field(min_length=1, max_length=128)
    prior_series_uid: str = Field(min_length=1, max_length=128)
    time_delta_days: int | None = None
    findings_text: str | None = None
    modality: str | None = None
    max_slices: int | None = Field(default=None, ge=1, le=85)
    window_preset: Literal["auto", "lung", "mediastinum", "bone", "abdomen", "mr"] | None = None
    requested_by: str | None = None
    model_version: str | None = None


PromptType = Literal["system", "summary", "impression", "comparison"]


class PromptTemplateResponse(ApiBaseModel):
    prompt_type: PromptType = Field(alias="promptType")
    name: str
    template_text: str = Field(alias="templateText")
    version: int | None = None
    is_active: bool = Field(alias="isActive")
    variables: list[str]
    created_by: str | None = Field(default=None, alias="createdBy")
    created_at: IsoDateTime | None = Field(default=None, alias="createdAt")
    updated_at: IsoDateTime | None = Field(default=None, alias="updatedAt")
    source: Literal["db", "env", "default"]
    default_text: str = Field(alias="defaultText")
    editable: bool
    max_length: int = Field(alias="maxLength")
    allowed_variables: list[str] = Field(alias="allowedVariables")


class PromptListResponse(ApiBaseModel):
    editable: bool
    max_length: int = Field(alias="maxLength")
    allowed_variables: dict[str, list[str]] = Field(alias="allowedVariables")
    prompts: list[PromptTemplateResponse]


class PromptUpdateRequest(ApiBaseModel):
    template_text: str = Field(alias="templateText")
    name: str | None = None
    actor_id: str | None = Field(default=None, alias="actorId")


class ReportRevisionResponse(ApiBaseModel):
    id: str
    report_id: str
    findings_text: str
    impression_text: str
    changed_by: str | None = None
    changed_at: IsoDateTime
    change_reason: str | None = None


# ---------------------------------------------------------------------------
# Report Comparisons (longitudinal context: current ↔ prior study pairing)
# ---------------------------------------------------------------------------


class ReportComparisonCreateRequest(ApiBaseModel):
    prior_study_uid: str = Field(min_length=1, max_length=256, alias="priorStudyUid")
    prior_series_uid: str | None = Field(default=None, max_length=256, alias="priorSeriesUid")
    time_delta_days: int | None = Field(default=None, alias="timeDeltaDays")


class ReportComparisonResponse(ApiBaseModel):
    id: str
    current_report_id: str
    prior_study_uid: str
    prior_series_uid: str | None = None
    time_delta_days: int | None = None
    created_at: IsoDateTime


# ---------------------------------------------------------------------------
# Critical Finding Alerts
# ---------------------------------------------------------------------------


class CriticalFindingAlertResponse(ApiBaseModel):
    id: str
    report_id: str
    finding_type: str
    severity: str
    matched_text: str | None = None
    notified_at: IsoDateTime
    acknowledged_by: str | None = None
    acknowledged_at: IsoDateTime | None = None


class CriticalFindingAcknowledgeRequest(ApiBaseModel):
    # Counts only without a login; otherwise the session says who it is.
    acknowledged_by: str | None = Field(default=None, alias="acknowledgedBy", max_length=256)


# ---------------------------------------------------------------------------
# Peer Review
# ---------------------------------------------------------------------------


class PeerReviewRequest(ApiBaseModel):
    assigned_to: str | None = Field(default=None, alias="assignedTo")
    comment: str | None = None

    @field_validator("comment", mode="before")
    @classmethod
    def sanitize_comment(cls, v: str | None) -> str | None:
        return sanitize_medical_text(v, MAX_COMMENT_LENGTH)


class PeerReviewSubmitRequest(ApiBaseModel):
    review_comment: str = Field(alias="reviewComment")
    decision: Literal["agree", "disagree", "revise"] = "agree"

    @field_validator("review_comment", mode="before")
    @classmethod
    def sanitize_review_comment(cls, v: str | None) -> str | None:
        return sanitize_medical_text(v, MAX_COMMENT_LENGTH)


class PeerReviewResponse(ApiBaseModel):
    id: str
    report_id: str
    requested_by: str
    assigned_to: str | None = None
    comment: str | None = None
    review_comment: str | None = None
    status: str
    decision: str | None = None
    created_at: IsoDateTime
    completed_at: IsoDateTime | None = None


# ---------------------------------------------------------------------------
# Audit Events
# ---------------------------------------------------------------------------


class AuditEventRequest(ApiBaseModel):
    event_type: str = Field(alias="eventType")
    # Ignored server-side: the actor is always taken from the authenticated
    # principal (see api/audit.py) so a caller cannot log events under
    # another user's identity. Kept accepted (not rejected) for backward
    # compatibility with existing clients that still send it.
    actor_id: str | None = Field(default=None, alias="actorId")
    report_id: str | None = Field(default=None, alias="reportId")
    study_id: str | None = Field(default=None, alias="studyId")
    timestamp: IsoDateTime | None = None
    metadata: dict[str, Any] | None = None


class AuditEventResponse(ApiBaseModel):
    id: str
    seq: int
    event_type: str
    actor_id: str | None = None
    report_id: str | None = None
    study_id: str | None = None
    timestamp: IsoDateTime
    metadata: dict[str, Any] | None = None
    prev_hash: str | None = None
    event_hash: str


class AuditChainVerificationResponse(ApiBaseModel):
    valid: bool
    broken_seqs: list[int] = Field(default_factory=list, alias="brokenSeqs")
    events_checked: int = Field(alias="eventsChecked")
