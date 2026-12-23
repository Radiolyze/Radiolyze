# API Endpoints (Current State)

All routes are served by the FastAPI orchestrator under the prefix `/api/v1` (exception: app-level health). The interactive OpenAPI specification is available at `/docs` on the running backend (Swagger UI).

## Health

`GET /api/v1/health`

- Shallow, public liveness check (`{"status": "ok"}`). No auth, no downstream calls — used by the Docker healthcheck and deployment smoke test.

`GET /api/v1/health/detailed`

- Authenticated deep readiness check: per-service breakdown (database, Redis, optional vLLM, MedASR, segmenter, Orthanc), probed concurrently.

## Auth

`POST /api/v1/auth/login`

- Login; sets the session token as an HttpOnly cookie

`GET /api/v1/auth/me`

- Current user (JWT)

`POST /api/v1/auth/users`

- Create user (admin); passwords need 12 characters and at most 72 bytes

`GET /api/v1/auth/users`

- List users (admin)

`PATCH /api/v1/auth/users/{user_id}`

- Reset the password and/or set `is_active` (admin); ends the user's open sessions

`POST /api/v1/auth/me/password`

- Change your own password; ends all your other sessions

`GET /api/v1/auth/session`

- `204` for a valid session, `401`/`403` otherwise. Asked by the reverse proxies before they forward a `/dicom-web` request

Every route except the health check, login and logout needs a session. Auth behavior: environment variable `AUTH_REQUIRED` (default `true`). When set to `false`, role checks are bypassed for development.

## Reports

`POST /api/v1/reports/create`

- Creates a report in the database, optionally with a `report_id`

`GET /api/v1/reports?status=...&limit=...&offset=...`

- Lists reports, with optional status filter

`GET /api/v1/reports/by-patient/{patient_id}`

- Reports for a patient

`GET /api/v1/reports/{report_id}`

- Report including status and content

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

- Audio upload (multipart: `file`, optional `report_id`, optional `language` as BCP-47/ISO hint e.g. `de-DE`); uses MedASR, a configurable OpenAI Audio-compatible service, or mock

`POST /api/v1/reports/generate-impression`

- AI impression; uses vLLM when enabled, otherwise mock. `400` for an `image_paths` entry outside `IMAGE_STORAGE_DIR` and `/tmp/dicom`

`POST /api/v1/reports/stream-impression`

- Streaming variant of impression generation

`POST /api/v1/reports/qa-check`

- QA checks. Updates `qa_status` / `qa_warnings` if `report_id` is given, the report is not finalized and the text is the saved one

`GET /api/v1/reports/{report_id}/revisions`

- Version history (report revisions)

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

- Submit a peer review

## Inference

`GET /api/v1/inference/schemas`

- JSON schemas for inference requests

`POST /api/v1/inference/queue`

- Queue a job in RQ; optional multimodal images (`image_urls` / `image_paths`)

`POST /api/v1/inference/localize`

- Localization inference (queued)

`GET /api/v1/inference/status/{job_id}`

- Status and result (DB, fallback RQ job)

## Prompts

`GET /api/v1/prompts`

- Active prompt templates including metadata (`editable`, `maxLength`, `allowedVariables`)

`GET /api/v1/prompts/{prompt_type}`

- Active prompt for `system|summary|impression`

`PUT /api/v1/prompts/{prompt_type}`

- Update a prompt (versioning + activation)

## QA Rules

`GET /api/v1/qa-rules`

- List of QA rules

`POST /api/v1/qa-rules`

- Create a rule. Rules are checked in addition to the built-in ones

`PATCH /api/v1/qa-rules/{rule_id}`

- Update a rule

`DELETE /api/v1/qa-rules/{rule_id}`

- Delete a rule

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

- Search guidelines

`GET /api/v1/guidelines`

- List guidelines

`POST /api/v1/guidelines`

- Create a guideline

`PATCH /api/v1/guidelines/{guideline_id}`

- Update a guideline

`DELETE /api/v1/guidelines/{guideline_id}`

- Delete a guideline

## Annotations

`POST /api/v1/annotations`

- Create an annotation

`GET /api/v1/annotations`

- List annotations (filtered by query parameters)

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

- Export statistics

`POST /api/v1/training/export`

- Data export

`POST /api/v1/training/manifest`

- Generate a manifest

`GET /api/v1/training/categories`

- Categories for training/export

## Monitoring

`GET /api/v1/metrics`

- Metrics (Prometheus-compatible depending on implementation)

`GET /api/v1/monitoring/drift`

- Drift monitoring

`GET /api/v1/monitoring/drift/snapshots`

- Drift snapshots

## Audit

`POST /api/v1/audit-log`

- For what only the client knows: `eventType` must be `report_opened`, `reportId` an existing report. Anything else is refused (`422`, `404`); all other events are recorded by the backend itself
- Actor, study and time come from the backend. `actorId`, `studyId`, `timestamp` and `metadata` are ignored

`GET /api/v1/audit-log?study_id=...&report_id=...&limit=...&offset=...`

- Read the audit log with filtering and pagination. `actor_name` is the username behind `actor_id`
- Radiologists see events of reports and studies; only admins see the rest, such as logins and accounts

## WebSocket

`WS /api/v1/ws`

- Live updates; authenticated via the HttpOnly auth cookie when `AUTH_REQUIRED=true`. The `token` query parameter (JWT) still works but is deprecated.
- Heartbeat: the server pings idle connections and closes them with code 4408 after `WS_IDLE_TIMEOUT_SECONDS`.

See also [WebSocket Events](websocket.md).
