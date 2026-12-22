# Audit Logging

## Purpose

Audit logs document all AI-assisted decisions and human interventions.

## Current State (Repo)

- Audit events are stored via `/api/v1/audit-log` in the orchestrator database
- Current fields: `event_type`, `actor_id`, `report_id`, `study_id`, `timestamp`, `metadata`
- Events are generated in the API layer and worker (queue + inference). A client can only report that a report was opened
- The actor is the logged-in user, never a name from the request. `system` stands for what happens by itself, such as drift monitoring
- Events from before this rule may carry `system`, `current-user` or a name chosen by the client
- Metadata optionally contains `source` (`api`, `worker`, `client`)
- Input hash / model version / output summary are recorded for inference, impression, QA, and ASR
  (ASR uses audio hash + length output, no transcripts)

## Minimum Required Fields

- Event Type (e.g. "asr_transcription", "report_approved")
- Actor ID (user or "system")
- Report ID + Study ID
- Timestamp (UTC)
- Model Version (for rule-based checks: `qa-rules-v1`)
- Input Hash (no PHI, e.g. findings/impression or audio blob)
- Output Summary (truncated; must not contain PHI)
- Source (api/worker/client)

## Logging Points

1. Report Creation
2. Report Opened
3. ASR Completed
4. MedGemma Inference (queued/started/completed/failed)
   - 2D `inference_*` (legacy frame-based pipeline)
   - `inference_volume_*` (P0.B server-side 3D volume preprocess + vLLM)
   - `inference_comparison_*` (P1.A longitudinal current-vs-prior comparison)
   - `inference_localize_rejected_modality` (P1.B modality lock; emitted when
     a non-CXR series tries the localization endpoint, before any vLLM call)
5. QA Check
6. Radiologist Edit/Save
7. Report Finalized/Approved
8. Logins (also refused ones), logouts, accounts and passwords
9. Annotations: created, changed, verified, deleted
10. Training data exports and manifests, with the studies they contain
11. Changes to QA rules and prompts

Not recorded: changes to templates and guidelines.

## Example

```json
{
  "event_type": "qa_passed",
  "actor_id": "system",
  "study_id": "st-123",
  "report_id": "r-123",
  "metadata": {
    "model_version": "medgemma-1.5-4b-it",
    "source": "api",
    "quality_score": 88
  },
  "timestamp": "2026-01-20T10:12:00Z"
}
```
