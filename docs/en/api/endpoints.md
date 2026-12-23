# API Endpoints (Current State)

All routes are served by the FastAPI orchestrator under the prefix `/api/v1`. The machine-readable OpenAPI specification is at `/openapi.json` on the backend port (8000, not published with `prod.yml`).

Unless noted, a route needs the role `radiologist` or `admin`; "any session" accepts every logged-in user, "admin" only admins.

## Health

`GET /api/v1/health`

- Shallow, public liveness check (`{"status": "ok"}`). No auth, no downstream calls — used by the Docker healthcheck and deployment smoke test.

`GET /api/v1/health/detailed`

- Authenticated deep readiness check: per-service breakdown (database, Redis, optional vLLM, MedASR, segmenter, Orthanc), probed concurrently.

## Auth

`POST /api/v1/auth/login`

- Login; sets the session token as an HttpOnly cookie
- `401` for wrong credentials, `403` for a disabled account, `429` after 5 attempts per minute for one account from one address

`POST /api/v1/auth/logout`

- Deletes the cookie

`GET /api/v1/auth/me`

- Current user (any session)

`POST /api/v1/auth/users`

- Create user (admin): `username`, `password`, `role` (`radiologist` or `admin`, default `radiologist`); passwords need 12 characters and at most 72 bytes. `409` if the name is taken

`GET /api/v1/auth/users`

- List users (admin)

`PATCH /api/v1/auth/users/{user_id}`

- Reset the password and/or set `is_active` (admin); ends the user's open sessions. `409` when deactivating yourself

`POST /api/v1/auth/me/password`

- Change your own password: `current_password`, `new_password` (any session); ends all your other sessions

`GET /api/v1/auth/session`

- `204` for a valid session, `401`/`403` otherwise. Asked by the reverse proxies before they forward a `/dicom-web` request

Every route except the health check, login and logout needs a session. Auth behavior: environment variable `AUTH_REQUIRED` (default `true`). When set to `false`, role checks are bypassed for development.

## Reports

`POST /api/v1/reports/create`

- Creates a report for `study_id` and `patient_id`, optionally with a `report_id`

`GET /api/v1/reports?status=...&limit=...&offset=...`

- Lists reports, with optional status filter

`GET /api/v1/reports/by-patient/{patient_id}`

- Reports for a patient, newest first

`GET /api/v1/reports/{report_id}`

- Report including status and content; the version is also sent as `ETag`

`PATCH /api/v1/reports/{report_id}`

- Updates findings/impression/status; audit events (`findings_saved`, `report_amended`, `report_updated`)
- `409` for a finalized report, and when `If-Match` names another version than the saved one. The version is `version` in every report response; it identifies the text and does not change with QA runs or AI jobs
- `status` cannot be set to `finalized` or `approved` here

`POST /api/v1/reports/{report_id}/finalize`

- Sign-off; sets status to `finalized`. The text can no longer be changed afterwards
- The logged-in user signs. `approvedBy`/`signature` only count with `AUTH_REQUIRED=false`
- Runs the QA checks on the saved text. `422` if a check fails, findings or impression are empty, or a critical finding is not acknowledged
- Send `If-Match` with the version you showed the user, so that they sign that text or nothing (`409`)
- `409` as well if the logged-in user has not opened this version (see `views`). Not checked with `AUTH_REQUIRED=false`

`POST /api/v1/reports/{report_id}/views`

- `{"version": "..."}`: the logged-in user has this version on screen. Send it when the full text is displayed, not when a list is loaded. An outdated version is ignored. Every report response carries the last one as `viewed_version`; saving a change on top of it moves it along

`POST /api/v1/reports/{report_id}/addenda`

- Appends a signed supplement to a finalized report (`409` for any other); returns the report with all `addenda`. Audit event `report_addendum_added`. PDF and SR exports include the addenda

`GET /api/v1/reports/{report_id}/export-sr?format=json|dicom`

- DICOM SR export (JSON or a Basic Text SR); audit event `report_exported`
- `dicom` also stores a signed report in the PACS. The header `X-Archived` says whether it is there (`true`/`false`); drafts never are. Exporting the same text again adds nothing; an addendum makes a new object in the same series

`POST /api/v1/reports/asr-transcript`

- Audio upload (multipart: `file`, optional `report_id`, optional `language` as BCP-47/ISO hint e.g. `de-DE`); uses MedASR or a configurable OpenAI Audio-compatible service, or mock if ASR is switched off
- `413` above `ASR_MAX_FILE_SIZE` (25 MB), `502` if the ASR service fails. The transcript is returned, not written into the report

`POST /api/v1/reports/generate-impression`

- AI impression; uses vLLM when enabled, otherwise mock. The text is a suggestion and is not written into the report
- `400` for an `image_paths` entry outside `IMAGE_STORAGE_DIR` and `/tmp/dicom`, `502` if the model fails

`POST /api/v1/reports/stream-impression`

- The same as server-sent events: one `data:` line per token, `data: [DONE]` at the end. A failing model just ends the stream; `image_paths` and `report_id` are ignored

`POST /api/v1/reports/qa-check`

- QA checks. Updates `qa_status` / `qa_warnings` if `report_id` is given, the report is not finalized and the text is the saved one

`GET /api/v1/reports/{report_id}/revisions`

- Version history: the text before each change, newest first

`POST /api/v1/reports/{report_id}/comparisons`

- Notes which prior study the report is compared with: `priorStudyUid`, optional `priorSeriesUid`, `timeDeltaDays`

`GET /api/v1/reports/{report_id}/comparisons`

- The prior studies noted for a report

`GET /api/v1/reports/{report_id}/export-pdf`

- PDF export of the report (501 if not available)

`POST /api/v1/reports/{report_id}/check-critical`

- Check the saved text for critical findings and bring the alerts in line with it: new findings get one, open alerts the text no longer has are dropped. Can be repeated; a signed report keeps the alerts it has
- Answers with all alerts of the report

`GET /api/v1/reports/{report_id}/critical-alerts`

- List of critical alerts

`PATCH /api/v1/reports/{report_id}/critical-alerts/{alert_id}/acknowledge`

- Acknowledge an alert. The logged-in user does; `acknowledgedBy` only counts with `AUTH_REQUIRED=false`
- `409` if it already is

`POST /api/v1/reports/{report_id}/request-review`

- Request peer review

`GET /api/v1/reports/{report_id}/reviews`

- Peer reviews for a report

`POST /api/v1/reports/{report_id}/reviews/{review_id}/submit`

- Submit a peer review: `reviewComment`, `decision` (`agree`, `disagree`, `revise`). `409` if it is already completed

## Inference

`GET /api/v1/inference/schemas`

- JSON schemas of the AI output and their version (any session)

`POST /api/v1/inference/queue`

- Queue a job in RQ: `findings_text` and/or images (`image_urls`, `image_paths`, `image_refs`); `422` without either

`POST /api/v1/inference/localize`

- Finding boxes on one image (`image_ref`). `422` if its modality is given and not CR/DX

`POST /api/v1/inference/volume`

- Analysis of a CT/MR series: `study_uid`, `series_uid`, optional `max_slices` (1–85), `window_preset`, `strategy`. The segmenter renders the slices

`POST /api/v1/inference/comparison`

- Current series against a prior one: `study_uid`, `series_uid`, `prior_study_uid`, `prior_series_uid`

`GET /api/v1/inference/status/{job_id}`

- Status (`queued`, `started`, `finished`, `failed`) and result (any session)

The four queue routes answer `404` for an unknown `report_id` and `409` if the images belong to another study than the report.

## Segmentation

`POST /api/v1/segmentation/jobs`

- Start a segmentation: `study_uid`, `series_uid`, `preset` (`bone` or `total`); answers `202` with the `job_id`

`GET /api/v1/segmentation/jobs/{job_id}`

- Status, progress and, when finished, the manifest (any session)

`GET /api/v1/segmentation/jobs/{job_id}/manifest`

- Labels with volumes and download URLs (any session); `409` until the job is finished

`GET /api/v1/segmentation/jobs/{job_id}/mesh/{label_id}?format=glb|vtp`

- Surface mesh of a label (any session)

`GET /api/v1/segmentation/jobs/{job_id}/mask/{label_id}`

- NIfTI mask of a label (any session)

`POST /api/v1/segmentation/jobs/{job_id}/push-to-pacs`

- Store the DICOM SEG in Orthanc. `409` if the job is not finished or has no DICOM SEG

`DELETE /api/v1/segmentation/jobs/{job_id}`

- Delete the job and its files; a running calculation is stopped

## Prompts

`GET /api/v1/prompts`

- Active prompt templates including metadata (`editable`, `maxLength`, `allowedVariables`); any session

`GET /api/v1/prompts/{prompt_type}`

- Active prompt for `system|summary|impression|comparison` (any session)

`PUT /api/v1/prompts/{prompt_type}`

- Update a prompt (admin; versioning + activation). `403` if `PROMPT_CONFIG_ENABLED` is off, `400` for an unknown variable

## QA Rules

`GET /api/v1/qa-rules`

- List of QA rules (any session); `activeOnly=true` leaves out inactive ones

`POST /api/v1/qa-rules`

- Create a rule (admin). Rules are checked in addition to the built-in ones

`PATCH /api/v1/qa-rules/{rule_id}`

- Update a rule (admin)

`DELETE /api/v1/qa-rules/{rule_id}`

- Delete a rule (admin)

## Report Templates

`GET /api/v1/report-templates`

- List templates

`POST /api/v1/report-templates`

- Create a template

`POST /api/v1/report-templates/populate`

- Populate a template with context

`GET /api/v1/report-templates/{template_id}/schema`

- Schema for a template

## Guidelines

`GET /api/v1/guidelines/search`

- Text search in title, body and keywords (`q`, `category`, `limit`); any session

`GET /api/v1/guidelines/semantic-search`

- The same by meaning, if `EMBEDDING_BASE_URL` is set; otherwise text search (any session)

`GET /api/v1/guidelines`

- List active guidelines (any session)

`POST /api/v1/guidelines`

- Create a guideline (admin)

`PATCH /api/v1/guidelines/{guideline_id}`

- Update a guideline (admin)

`DELETE /api/v1/guidelines/{guideline_id}`

- Delete a guideline (admin)

## Annotations

`POST /api/v1/annotations`

- Create an annotation

`GET /api/v1/annotations`

- List annotations; filters `study_id`, `series_id`, `category`, `verified_only`, plus `limit` and `offset`

`GET /api/v1/annotations/{annotation_id}`

- Single annotation

`PATCH /api/v1/annotations/{annotation_id}`

- Update an annotation

`DELETE /api/v1/annotations/{annotation_id}`

- Delete an annotation

`POST /api/v1/annotations/{annotation_id}/verify`

- Verify an annotation

## Training / Export (Research)

`GET /api/v1/training/stats`

- Export statistics (any session)

`POST /api/v1/training/export`

- Data export as ZIP (admin). All images of a patient are on one side of the split. With `anonymize` (default) ids become pseudonyms and notes are left out, see [Data Protection](../compliance/datenschutz.md#dicom-anonymisation)

`POST /api/v1/training/manifest`

- Generate a manifest (admin)

`GET /api/v1/training/categories`

- Annotation categories with counts (any session)

## Monitoring

`GET /api/v1/metrics`

- Counters as JSON: reports by status, QA status, AI jobs by status, audit events, failed jobs per queue. Not in Prometheus format

`GET /api/v1/monitoring/drift`

- Drift report (`window_days`, `baseline_days`); `persist=true` stores it as a snapshot

`GET /api/v1/monitoring/drift/snapshots`

- Drift snapshots

## Audit

`POST /api/v1/audit-log`

- For what only the client knows: `eventType` must be `report_opened`, `reportId` an existing report. Anything else is refused (`422`, `404`); all other events are recorded by the backend itself
- Actor, study and time come from the backend. `actorId`, `studyId`, `timestamp` and `metadata` are ignored

`GET /api/v1/audit-log?study_id=...&report_id=...&limit=...&offset=...`

- Read the audit log with filtering and pagination. `actor_name` is the username behind `actor_id`
- Radiologists see events of reports and studies; only admins see the rest, such as logins and accounts

`GET /api/v1/audit-log/verify`

- Recomputes the hash chain (admin): `valid`, `brokenSeqs`, `eventsChecked`

## WebSocket

`WS /api/v1/ws`

- Live updates; authenticated via the HttpOnly auth cookie when `AUTH_REQUIRED=true`. The `token` query parameter (JWT) still works but is deprecated.
- Heartbeat: the server pings idle connections and closes them with code 4408 after `WS_IDLE_TIMEOUT_SECONDS`.

See also [WebSocket Events](websocket.md).
