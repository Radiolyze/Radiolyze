# Observability

## Logs

- Application Logs von Backend und Workern (`docker compose logs backend worker`). Eigene Meldungen des Backends sind JSON-Zeilen, die des Servers und der Worker einfacher Text. Jede API-Antwort traegt eine `X-Request-ID`
- Audit-Log (EU AI Act) in der Datenbanktabelle `audit_events`
- Viewer-Fehler stehen nur in der Konsole des Browsers; sie werden nicht gesammelt

Mit `prod.yml` behaelt Docker pro Dienst 5 Dateien zu 10 MB.

## Metrics

| Was | Wo |
|---|---|
| Berichte, QA-Status, KI-Jobs, gescheiterte Jobs | `GET /api/v1/metrics`, Seite `/dashboard` |
| Konfidenz, Fehlerrate, QA-Pass-Rate und -Score im Verlauf | `GET /api/v1/monitoring/drift`, Seite `/monitoring` |
| Latenz von KI-Antworten und Diktaten | `latency_ms` in den Metadaten der Audit-Events |
| Anfragen, Warteschlange und Cache des Modells | `http://localhost:8002/metrics` (vLLM, Prometheus-Format) |

Von selbst schlaegt nichts Alarm. Ladezeiten von Bildern werden nicht gemessen.

### API Snapshot

Der Orchestrator bietet eine einfache JSON-Metrik unter `/api/v1/metrics` mit:

- `reports_total`
- `reports_by_status`
- `qa_status_counts`
- `inference_job_status_counts`
- `audit_events_total`
- `dead_letter_queue_counts`: endgueltig gescheiterte Jobs pro Queue. Sie bleiben fuer `DEAD_LETTER_TTL` (7 Tage) erhalten

## Drift Monitoring

Eine einfache Drift-Auswertung ist unter `/api/v1/monitoring/drift` verfuegbar.
Standardmaessig werden die letzten 7 Tage gegen die vorigen 7 Tage verglichen.
Das Backend speichert ausserdem alle 24 Stunden selbst eine (`DRIFT_SCHEDULE_HOURS`,
`0` schaltet es ab; `DRIFT_WINDOW_DAYS`, `DRIFT_BASELINE_DAYS`).

Query-Parameter:

- `window_days` (Default: 7, 1-90)
- `baseline_days` (Default: window_days, 1-365)

Die Antwort enthaelt Summary-Werte fuer Inference und QA sowie Deltas und Alerts.
Alert-Schwellen lassen sich ueber Umgebungsvariablen des Dienstes `backend`
konfigurieren. `docker-compose.yml` reicht sie nicht aus `.env` weiter; in einem
eigenen Overlay setzen:

- `DRIFT_CONFIDENCE_DELTA` (Default: 0.1)
- `DRIFT_INFERENCE_FAILURE_DELTA` (Default: 0.05)
- `DRIFT_QA_PASS_RATE_DELTA` (Default: 0.1)
- `DRIFT_QA_SCORE_DELTA` (Default: 5.0)

Optional kann ein Snapshot persistiert werden:

- `GET /api/v1/monitoring/drift?persist=true`
- Snapshots koennen via `/api/v1/monitoring/drift/snapshots` abgefragt werden
- Persistenz erzeugt Audit Events (`drift_snapshot_created`, `drift_alert_triggered`)

Die Konfidenz sagt wenig aus: vLLM liefert keine, daher ist sie bei Zusammenfassungen
immer `VLLM_DEFAULT_CONFIDENCE` (0.0).

## Tracing

Backend und Worker senden OpenTelemetry-Traces an den Dienst `jaeger`. Die Oberflaeche
liegt unter `http://localhost:16686`, nur auf dem Server. Die Traces liegen im Speicher
und sind nach einem Neustart weg. `ENABLE_TRACING=false` in `.env` schaltet Tracing ab.
