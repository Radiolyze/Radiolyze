# Observability

## Logs

- Application logs of backend and workers (`docker compose logs backend worker`). The backend's own messages are JSON lines, those of the server and the workers plain text. Every API answer carries an `X-Request-ID`
- Audit log (EU AI Act) in the database table `audit_events`
- Viewer errors only appear in the console of the browser; they are not collected

With `prod.yml`, Docker keeps 5 files of 10 MB per service.

## Metrics

| What | Where |
|---|---|
| Reports, QA status, AI jobs, failed jobs | `GET /api/v1/metrics`, page `/dashboard` |
| Confidence, failure rate, QA pass rate and score over time | `GET /api/v1/monitoring/drift`, page `/monitoring` |
| Latency of AI answers and dictations | `latency_ms` in the metadata of the audit events |
| Requests, queue and cache of the model | `http://localhost:8002/metrics` (vLLM, Prometheus format) |

Nothing raises an alarm by itself. Load times of images are not measured.

### API Snapshot

The orchestrator exposes a simple JSON metrics endpoint at `/api/v1/metrics` with:

- `reports_total`
- `reports_by_status`
- `qa_status_counts`
- `inference_job_status_counts`
- `audit_events_total`
- `dead_letter_queue_counts`: jobs that failed for good, per queue. They stay for `DEAD_LETTER_TTL` (7 days)

## Drift Monitoring

A simple drift evaluation is available at `/api/v1/monitoring/drift`.
By default, the last 7 days are compared against the preceding 7 days.
The backend also stores one by itself every 24 hours (`DRIFT_SCHEDULE_HOURS`,
`0` turns it off; `DRIFT_WINDOW_DAYS`, `DRIFT_BASELINE_DAYS`).

Query parameters:

- `window_days` (Default: 7, 1-90)
- `baseline_days` (Default: window_days, 1-365)

The response contains summary values for inference and QA along with deltas and alerts.
Alert thresholds can be configured via environment variables of the `backend`
service. `docker-compose.yml` does not pass them on from `.env`; set them in an
overlay of your own:

- `DRIFT_CONFIDENCE_DELTA` (Default: 0.1)
- `DRIFT_INFERENCE_FAILURE_DELTA` (Default: 0.05)
- `DRIFT_QA_PASS_RATE_DELTA` (Default: 0.1)
- `DRIFT_QA_SCORE_DELTA` (Default: 5.0)

A snapshot can optionally be persisted:

- `GET /api/v1/monitoring/drift?persist=true`
- Snapshots can be queried via `/api/v1/monitoring/drift/snapshots`
- Persistence generates audit events (`drift_snapshot_created`, `drift_alert_triggered`)

The confidence says little: vLLM returns none, so for summaries it is always
`VLLM_DEFAULT_CONFIDENCE` (0.0).

## Tracing

Backend and workers send OpenTelemetry traces to the service `jaeger`. The
interface is at `http://localhost:16686`, on the server only. The traces are kept
in memory and are gone after a restart. `ENABLE_TRACING=false` in `.env` turns
tracing off.
