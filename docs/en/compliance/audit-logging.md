# Audit Logging

## Purpose

Audit logs document AI jobs, changes to reports, approvals and changes to accounts.

## Current State (Repo)

- Audit events are stored in the PostgreSQL table `audit_events` (`backend/app/audit.py`) and read via `GET /api/v1/audit-log`
- Radiologists see the events of reports and studies, admins all
- Current fields: `seq`, `event_type`, `actor_id`, `report_id`, `study_id`, `timestamp`, `metadata`, `prev_hash`, `event_hash`
- Each event carries the hash of the one before. `GET /api/v1/audit-log/verify` (admins only) recomputes the chain and names events that were changed or follow a gap. Nothing runs this check by itself, and it does not prevent changes in the database. Events missing at the end or a chain that was completely recomputed can only be noticed by comparison with an export or a backup
- Events are generated in the API layer and worker (queue + inference). A client can only report that a report was opened
- The actor is the logged-in user, never a name from the request. `system` stands for what happens by itself, such as drift monitoring
- Events from before this rule may carry `system`, `current-user` or a name chosen by the client
- Metadata contains `source` (`api`, `worker`, `client`, `scheduler`)
- Input hash / model version / output summary are recorded for inference, impression, QA, and ASR
  (ASR uses audio hash + length output, no transcripts)
- The output summary of AI jobs is the first 240 characters of the AI text. Nothing checks it for PHI
- The texts themselves are not in the log: earlier versions of a report are in `report_revisions`, AI texts in `inference_jobs`

## Fields of AI, QA and ASR Events

- Event Type (e.g. "asr_transcription", "report_approved")
- Actor ID (user or "system")
- Report ID + Study ID
- Timestamp (UTC)
- Model Version (for rule-based checks: `qa-rules-v2`)
- Input Hash (no PHI, e.g. findings/impression or audio blob)
- Output Summary (truncated)
- Source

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
7. Report Finalized/Approved, addenda, exports
8. Logins (also refused ones), logouts, accounts and passwords
9. Annotations: created, changed, verified, deleted
10. Training data exports and manifests, with the studies they contain
11. Changes to QA rules and prompts
12. Critical findings: detected, withdrawn, acknowledged
13. Segmentations, peer reviews, drift snapshots and drift alerts

Not recorded: changes to templates and guidelines.

## Example

```json
{
  "event_type": "qa_check_run",
  "actor_id": "5b1f7c1e-…",
  "study_id": "st-123",
  "report_id": "r-123",
  "metadata": {
    "model_version": "qa-rules-v2",
    "source": "api",
    "status": "warn",
    "quality_score": 78.0,
    "input_hash": "9f2c…"
  },
  "timestamp": "2026-01-20T10:12:00Z"
}
```
