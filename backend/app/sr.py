from __future__ import annotations

import io
import json
import uuid
from collections.abc import Sequence as SequenceABC
from datetime import datetime
from typing import Any

from .models import FINAL_STATUSES, Report, ReportAddendum
from .utils.time import ensure_utc, format_datetime

SR_SOP_CLASS_UID = "1.2.840.10008.5.1.4.1.1.88.11"
SR_SERIES_NUMBER = 9000  # Behind the images.
SR_MEDIA_TYPE_JSON = "application/dicom+json"
SR_MEDIA_TYPE_BINARY = "application/dicom"

try:
    import pydicom
    from pydicom.dataset import Dataset, FileDataset, FileMetaDataset
    from pydicom.sequence import Sequence
    from pydicom.uid import PYDICOM_IMPLEMENTATION_UID, ExplicitVRLittleEndian
except ImportError:  # pragma: no cover - handled at runtime
    pydicom = None
    Dataset = None
    FileDataset = None
    FileMetaDataset = None
    Sequence = None
    ExplicitVRLittleEndian = None
    PYDICOM_IMPLEMENTATION_UID = None


def _uid(*parts: object) -> str:
    """The same parts give the same UID, so a repeated export is no new object."""
    return f"2.25.{uuid.uuid5(uuid.NAMESPACE_OID, json.dumps(parts, default=str)).int}"


def _series_uid(report: Report) -> str:
    return _uid("radiolyze-sr-series", report.id)


def _instance_uid(report: Report, addenda: SequenceABC[ReportAddendum]) -> str:
    return _uid(
        "radiolyze-sr",
        report.id,
        report.status,
        report.findings_text,
        report.impression_text,
        report.approved_by,
        [addendum.id for addendum in addenda],
    )


def _content_time(report: Report, addenda: SequenceABC[ReportAddendum]) -> datetime:
    """When the text got its present form, which is not when it is exported."""
    if addenda:
        return max(ensure_utc(addendum.created_at) for addendum in addenda)
    return ensure_utc(report.approved_at or report.updated_at)


def _code_item(code: str, scheme: str, meaning: str) -> Any:
    item = Dataset()
    item.CodeValue = code
    item.CodingSchemeDesignator = scheme
    item.CodeMeaning = meaning
    return item


def _text_item(code: str, meaning: str, text: str) -> Any:
    item = Dataset()
    item.RelationshipType = "CONTAINS"
    item.ValueType = "TEXT"
    item.ConceptNameCodeSequence = Sequence([_code_item(code, "DCM", meaning)])
    item.TextValue = text
    return item


def _addendum_text(addendum: ReportAddendum) -> str:
    """The text with its signature, which the SR's single verifier cannot name."""
    return f"{addendum.text}\n\n{addendum.author_name}, {format_datetime(addendum.created_at)}"


# Has to be the same in every object of a study, and present even if empty.
_STUDY_ATTRIBUTES = (
    "PatientName",
    "PatientID",
    "PatientBirthDate",
    "PatientSex",
    "StudyDate",
    "StudyTime",
    "StudyID",
    "AccessionNumber",
    "ReferringPhysicianName",
)


def _build_sr_dataset(
    report: Report,
    addenda: SequenceABC[ReportAddendum] = (),
    study: dict[str, Any] | None = None,
) -> Any:
    """A Basic Text SR. ``study`` is what the PACS knows about it (DICOM JSON)."""
    if pydicom is None:
        raise RuntimeError("pydicom is required for binary SR export")

    is_signed = report.status in FINAL_STATUSES
    sr_instance_uid = _instance_uid(report, addenda)
    content_time = _content_time(report, addenda)
    known = Dataset.from_json(study) if study else Dataset()

    file_meta = FileMetaDataset()
    file_meta.MediaStorageSOPClassUID = SR_SOP_CLASS_UID
    file_meta.MediaStorageSOPInstanceUID = sr_instance_uid
    file_meta.TransferSyntaxUID = ExplicitVRLittleEndian
    file_meta.ImplementationClassUID = PYDICOM_IMPLEMENTATION_UID

    dataset = FileDataset(None, {}, file_meta=file_meta, preamble=b"\0" * 128)
    dataset.SpecificCharacterSet = "ISO_IR 192"
    for name in _STUDY_ATTRIBUTES:
        setattr(dataset, name, known.get(name) or "")
    if not study:
        dataset.PatientID = report.patient_id
    if known.get("StudyDescription"):
        dataset.StudyDescription = known.StudyDescription
    dataset.StudyInstanceUID = report.study_id

    dataset.SOPClassUID = SR_SOP_CLASS_UID
    dataset.SOPInstanceUID = sr_instance_uid
    dataset.Modality = "SR"
    dataset.SeriesInstanceUID = _series_uid(report)
    dataset.SeriesNumber = SR_SERIES_NUMBER
    dataset.SeriesDescription = "Radiolyze Report"
    dataset.ReferencedPerformedProcedureStepSequence = Sequence()
    dataset.PerformedProcedureCodeSequence = Sequence()
    dataset.Manufacturer = "Radiolyze"
    dataset.InstanceNumber = len(addenda) + 1
    dataset.ContentDate = content_time.strftime("%Y%m%d")
    dataset.ContentTime = content_time.strftime("%H%M%S")
    dataset.CompletionFlag = "COMPLETE" if is_signed else "PARTIAL"
    dataset.VerificationFlag = "UNVERIFIED"

    if is_signed and report.approved_by:
        verifier = Dataset()
        verifier.VerifyingObserverName = report.approved_by
        verifier.VerifyingObserverIdentificationCodeSequence = Sequence()
        # Must not be empty.
        verifier.VerifyingOrganization = known.get("InstitutionName") or "Unknown"
        verified_at = ensure_utc(report.approved_at or report.updated_at)
        verifier.VerificationDateTime = verified_at.strftime("%Y%m%d%H%M%S+0000")
        dataset.VerificationFlag = "VERIFIED"
        dataset.VerifyingObserverSequence = Sequence([verifier])

    # The dataset itself is the root of the content tree.
    dataset.ValueType = "CONTAINER"
    dataset.ContinuityOfContent = "SEPARATE"
    dataset.ConceptNameCodeSequence = Sequence(
        [_code_item("18748-4", "LN", "Diagnostic Imaging Report")]
    )
    content = []
    if report.findings_text:
        content.append(_text_item("121071", "Finding", report.findings_text))
    if report.impression_text:
        content.append(_text_item("121073", "Impression", report.impression_text))
    content += [_text_item("121078", "Addendum", _addendum_text(a)) for a in addenda]
    if content:
        dataset.ContentSequence = Sequence(content)

    return dataset


def build_sr_payload(report: Report, addenda: SequenceABC[ReportAddendum] = ()) -> dict[str, Any]:
    content_time = _content_time(report, addenda)

    return {
        "format": "dicom-sr-json-draft",
        "sopClassUid": SR_SOP_CLASS_UID,
        "sopInstanceUid": _instance_uid(report, addenda),
        "studyInstanceUid": report.study_id,
        "seriesInstanceUid": _series_uid(report),
        "modality": "SR",
        "contentDate": content_time.strftime("%Y%m%d"),
        "contentTime": content_time.strftime("%H%M%S"),
        "patientId": report.patient_id,
        "reportId": report.id,
        "reportStatus": report.status,
        "reportTimestamps": {
            "createdAt": format_datetime(report.created_at),
            "updatedAt": format_datetime(report.updated_at),
            "approvedAt": format_datetime(report.approved_at),
        },
        "author": report.approved_by,
        "sections": [
            {"title": "Findings", "text": report.findings_text},
            {"title": "Impression", "text": report.impression_text},
            *({"title": "Addendum", "text": _addendum_text(a)} for a in addenda),
        ],
    }


def build_sr_export(
    report: Report,
    export_format: str,
    addenda: SequenceABC[ReportAddendum] = (),
    study: dict[str, Any] | None = None,
) -> tuple[bytes, str, str]:
    normalized = export_format.lower()
    if normalized == "dicom":
        dataset = _build_sr_dataset(report, addenda, study)
        buffer = io.BytesIO()
        dataset.save_as(buffer, enforce_file_format=True)
        filename = f"report-{report.id}-sr.dcm"
        return buffer.getvalue(), filename, SR_MEDIA_TYPE_BINARY

    payload = build_sr_payload(report, addenda)
    content = json.dumps(payload, ensure_ascii=True, indent=2)
    filename = f"report-{report.id}-sr.json"
    return content.encode("utf-8"), filename, SR_MEDIA_TYPE_JSON
