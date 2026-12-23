# API Schemas (Ist)

Die meistgenutzten Schemas als Beispiele. Die vollständige Liste steht in `/openapi.json` am laufenden Backend.

## ReportCreateRequest

```json
{
  "study_id": "st-123",
  "patient_id": "p-001",
  "status": "pending",
  "findings_text": "",
  "impression_text": "",
  "report_id": "r-optional"
}
```

## ReportResponse

```json
{
  "id": "r-123",
  "study_id": "st-123",
  "patient_id": "p-001",
  "status": "finalized",
  "findings_text": "Rundherd im rechten Oberlappen ...",
  "impression_text": "Beurteilung ...",
  "created_at": "2026-01-20T10:05:00+00:00",
  "updated_at": "2026-01-20T10:05:00+00:00",
  "approved_at": "2026-01-20T10:20:00+00:00",
  "approved_by": "dr.radiologe",
  "qa_status": "warn",
  "qa_warnings": [
    "Fleischner-Kriterien fuer Rundherd pruefen."
  ],
  "structuredData": null,
  "inference_status": "finished",
  "inference_summary": "Rundherd im rechten Oberlappen ...",
  "inference_confidence": 0.0,
  "inference_model_version": "medgemma-radiology",
  "inference_job_id": "job-123",
  "inference_completed_at": "2026-01-20T10:12:00+00:00",
  "version": "9f2c4b7e1a0d3c58",
  "viewed_version": "9f2c4b7e1a0d3c58",
  "addenda": [
    {
      "id": "a-1",
      "report_id": "r-123",
      "text": "Rechts, nicht links.",
      "author_name": "dr.radiologe",
      "created_at": "2026-01-21T08:00:00+00:00"
    }
  ]
}
```

## ReportFinalizeRequest

```json
{
  "approvedBy": "Dr. Radiologe",
  "signature": "Dr. Radiologe"
}
```

Wird nur ohne Anmeldung gelesen; sonst unterschreibt der angemeldete Benutzer.

## ReportAddendumRequest

```json
{
  "text": "Rechts, nicht links.",
  "author": "Dr. Radiologe"
}
```

`author` wird nur ohne Anmeldung gelesen.

## ReportUpdateRequest

```json
{
  "findings_text": "Befund ...",
  "impression_text": "Beurteilung ...",
  "status": "draft",
  "structuredData": {},
  "actorId": "dr-radiologe"
}
```

Weggelassene Felder bleiben, wie sie sind. `actorId` wird nur ohne Anmeldung gelesen.

## ReportListResponse

Ein JSON-Array aus [ReportResponse](#reportresponse).

## ASRResponse

```json
{
  "text": "Im CT Thorax mit Kontrastmittel ...",
  "confidence": 0.92,
  "timestamp": "2026-01-20T10:10:00+00:00"
}
```

## ImpressionRequest

```json
{
  "report_id": "r-123",
  "findings_text": "Im CT Thorax ...",
  "image_urls": ["https://example.local/images/series-1/frame-1.jpg"],
  "image_paths": ["/data/images/series-1/frame-1.jpg"]
}
```

## ImpressionResponse

```json
{
  "text": "Suspekter Rundherd ...",
  "confidence": 0.0,
  "model": "medgemma-radiology",
  "generated_at": "2026-01-20T10:11:00+00:00",
  "metadata": { "provider": "vllm", "latency_ms": 2140 }
}
```

Der Text ist ein Vorschlag und wird nicht gespeichert. vLLM liefert keine Konfidenz; `confidence` ist dann `VLLM_DEFAULT_CONFIDENCE` (0.0).

## QAResponse

```json
{
  "passes": true,
  "failures": [],
  "warnings": [
    "Fleischner-Kriterien fuer Rundherd pruefen."
  ],
  "quality_score": 78,
  "checks": [
    {
      "id": "qa-findings",
      "name": "Findings vorhanden",
      "status": "pass",
      "message": null
    }
  ]
}
```

## InferenceQueueRequest

```json
{
  "report_id": "r-123",
  "study_id": "st-123",
  "findings_text": "Im CT Thorax ...",
  "image_urls": ["https://example.local/images/series-1/frame-1.jpg"],
  "image_paths": ["/data/images/series-1/frame-1.jpg"],
  "image_refs": [
    {
      "study_id": "st-123",
      "series_id": "se-456",
      "instance_id": "1.2.3.4",
      "frame_index": 12,
      "stack_index": 120,
      "wado_url": "https://example.local/dicom-web/.../frames/12/rendered",
      "image_id": "wadors:https://example.local/dicom-web/.../frames/12",
      "study_date": "2026-01-20",
      "series_description": "CT Thorax",
      "series_modality": "CT",
      "role": "current"
    }
  ],
  "requested_by": "system",
  "model_version": "medgemma-radiology"
}
```

`frame_index` zählt ab 1, wie die Frame-Nummer in der DICOMweb-URL. `requested_by` wird nur ohne Anmeldung gelesen; `model_version` ist optional.

## InferenceQueueResponse

```json
{
  "job_id": "job-123",
  "status": "queued",
  "queued_at": "2026-01-20T10:08:10+00:00",
  "report_id": "r-123",
  "study_id": "st-123",
  "model_version": "medgemma-radiology"
}
```

## InferenceStatusResponse

```json
{
  "job_id": "job-123",
  "status": "finished",
  "queued_at": "2026-01-20T10:08:10+00:00",
  "started_at": "2026-01-20T10:08:15+00:00",
  "ended_at": "2026-01-20T10:08:20+00:00",
  "result": {
    "summary": "Rundherd im rechten Oberlappen ...",
    "confidence": 0.0,
    "model_version": "medgemma-radiology",
    "completed_at": "2026-01-20T10:08:20+00:00",
    "image_refs": [
      {
        "study_id": "st-123",
        "series_id": "se-456",
        "instance_id": "1.2.3.4",
        "frame_index": 12,
        "stack_index": 120,
        "wado_url": "https://example.local/dicom-web/.../frames/12/rendered",
        "image_id": "wadors:https://example.local/dicom-web/.../frames/12",
        "study_date": "2026-01-20",
        "series_description": "CT Thorax",
        "series_modality": "CT",
        "role": "current"
      }
    ],
    "evidence_indices": [1],
    "findings": null,
    "metadata": { "provider": "vllm", "json_schema_valid": true }
  },
  "error": null
}
```

## AuditLogEntry (Response)

```json
{
  "id": "a-123",
  "seq": 42,
  "event_type": "report_approved",
  "actor_id": "u-001",
  "actor_name": "dr.doe",
  "study_id": "st-123",
  "report_id": "r-123",
  "timestamp": "2026-01-20T10:12:00+00:00",
  "metadata": {
    "signature": "dr.doe",
    "content_version": "9f2c4b7e1a0d3c58",
    "viewed_at": "2026-01-20T10:11:30+00:00",
    "source": "api"
  },
  "prev_hash": "5d0c...",
  "event_hash": "b71e..."
}
```

## WebSocket Event

```json
{
  "type": "report_status",
  "reportId": "r-123",
  "payload": {
    "qaStatus": "pass",
    "aiStatus": "idle",
    "asrStatus": "idle",
    "status": "finalized"
  },
  "timestamp": "2026-01-20T10:08:12+00:00"
}
```

## PromptListResponse

```json
{
  "editable": true,
  "maxLength": 4000,
  "allowedVariables": {
    "system": [],
    "summary": ["findings_text", "image_manifest"],
    "impression": ["findings_text", "image_manifest"],
    "comparison": ["current_manifest", "findings_text", "prior_manifest", "time_delta_days"]
  },
  "prompts": [
    {
      "promptType": "summary",
      "name": "summary-default",
      "templateText": "Task: Summarize...",
      "version": 1,
      "isActive": true,
      "variables": ["findings_text", "image_manifest"],
      "createdBy": "system",
      "createdAt": "2026-01-20T10:12:00+00:00",
      "updatedAt": "2026-01-20T10:12:00+00:00",
      "source": "db",
      "defaultText": "Task: Summarize...",
      "editable": true,
      "maxLength": 4000,
      "allowedVariables": ["findings_text", "image_manifest"]
    }
  ]
}
```

## PromptUpdateRequest

```json
{
  "templateText": "Task: Summarize ...",
  "name": "summary-v2",
  "actorId": "admin"
}
```

`actorId` wird nur ohne Anmeldung gelesen.
