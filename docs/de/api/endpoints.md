# API Endpunkte (Ist)

Alle Routen liegen unter dem FastAPI-Orchestrator mit Praefix `/api/v1` (Ausnahme: App-Level Health). Die interaktive OpenAPI-Spezifikation steht am laufenden Backend unter `/docs` (Swagger UI).

## Health

`GET /api/v1/health`

- Flacher, öffentlicher Liveness-Check (`{"status": "ok"}`). Keine Auth, keine Downstream-Aufrufe — wird vom Docker-Healthcheck und dem Deployment-Smoke-Test genutzt.

`GET /api/v1/health/detailed`

- Authentifizierter Deep-Readiness-Check: Aufschlüsselung pro Service (Datenbank, Redis, optional vLLM, MedASR, Segmenter, Orthanc), parallel geprüft.

## Auth

`POST /api/v1/auth/login`

- Login, setzt das Session-Token als HttpOnly-Cookie

`GET /api/v1/auth/me`

- Aktueller Benutzer (JWT)

`POST /api/v1/auth/users`

- Benutzer anlegen (Admin); Passwoerter brauchen 12 Zeichen und hoechstens 72 Bytes

`GET /api/v1/auth/users`

- Benutzer auflisten (Admin)

`PATCH /api/v1/auth/users/{user_id}`

- Passwort zuruecksetzen und/oder `is_active` setzen (Admin); beendet offene Sitzungen des Benutzers

`POST /api/v1/auth/me/password`

- Eigenes Passwort aendern; beendet alle anderen eigenen Sitzungen

`GET /api/v1/auth/session`

- `204` bei gueltiger Sitzung, sonst `401`/`403`. Wird von den Reverse Proxies gefragt, bevor sie eine `/dicom-web`-Anfrage weiterleiten

Jede Route ausser Health-Check, Login und Logout braucht eine Sitzung. Auth-Verhalten: Umgebungsvariable `AUTH_REQUIRED` (Standard `true`). Bei `false` werden Rollen-Checks fuer die Entwicklung umgangen.

## Reports

`POST /api/v1/reports/create`

- Erstellt Report in der DB, optional mit `report_id`

`GET /api/v1/reports?status=...&limit=...&offset=...`

- Listet Reports, optional Status-Filter

`GET /api/v1/reports/by-patient/{patient_id}`

- Reports eines Patienten

`GET /api/v1/reports/{report_id}`

- Report inkl. Status und Inhalte

`PATCH /api/v1/reports/{report_id}`

- Aktualisiert Findings/Impression/Status; Audit-Events (`findings_saved`, `report_amended`, `report_updated`)
- `409` bei einem freigegebenen Report und wenn `If-Match` eine andere als die gespeicherte Version nennt. Die Version steht als `version` in jeder Report-Antwort; sie kennzeichnet den Text und aendert sich nicht durch QA-Laeufe oder KI-Jobs
- `status` laesst sich hier nicht auf `finalized` oder `approved` setzen

`POST /api/v1/reports/{report_id}/finalize`

- Freigabe, Status `finalized`. Der Text laesst sich danach nicht mehr aendern
- Es unterschreibt der angemeldete Benutzer. `approvedBy`/`signature` zaehlen nur bei `AUTH_REQUIRED=false`
- Prueft den gespeicherten Text mit den QA-Regeln. `422`, wenn eine Pruefung fehlschlaegt, Befund oder Beurteilung leer sind oder ein kritischer Befund nicht quittiert ist
- `If-Match` mit der angezeigten Version mitsenden: dann wird genau dieser Text unterschrieben oder keiner (`409`)
- `409` auch, wenn der angemeldete Benutzer diese Version nicht geoeffnet hatte (siehe `views`). Entfaellt bei `AUTH_REQUIRED=false`

`POST /api/v1/reports/{report_id}/views`

- `{"version": "..."}`: Der angemeldete Benutzer hat diese Version auf dem Bildschirm. Senden, wenn der ganze Text angezeigt wird, nicht beim Laden einer Liste. Eine veraltete Version wird ignoriert. Jede Report-Antwort nennt die letzte als `viewed_version`; wer darauf aufbauend speichert, behaelt sie

`POST /api/v1/reports/{report_id}/addenda`

- Haengt einem freigegebenen Report einen unterschriebenen Nachtrag an (sonst `409`); liefert den Report mit allen `addenda`. Audit-Event `report_addendum_added`. PDF- und SR-Export enthalten die Nachtraege

`GET /api/v1/reports/{report_id}/export-sr?format=json|dicom`

- DICOM SR Export (JSON oder Basic Text SR); Audit `report_exported`
- `dicom` legt einen freigegebenen Report auch im PACS ab. Der Header `X-Archived` sagt, ob er dort ist (`true`/`false`); Entwuerfe sind es nie. Derselbe Text wird kein zweites Mal abgelegt; ein Nachtrag ergibt ein neues Objekt in derselben Serie

`POST /api/v1/reports/asr-transcript`

- Audio-Upload (multipart: `file`, optional `report_id`, optional `language` als BCP-47/ISO-Hint z.B. `de-DE`); MedASR, konfigurierbarer OpenAI-Audio-kompatibler Dienst, oder Mock

`POST /api/v1/reports/generate-impression`

- KI-Impression; vLLM wenn aktiviert, sonst Mock. `400` bei einem Eintrag in `image_paths` ausserhalb von `IMAGE_STORAGE_DIR` und `/tmp/dicom`

`POST /api/v1/reports/stream-impression`

- Streaming-Variante der Impression

`POST /api/v1/reports/qa-check`

- QA-Pruefungen. Aktualisiert `qa_status` / `qa_warnings`, wenn `report_id` gesetzt, der Report nicht freigegeben und der Text der gespeicherte ist

`GET /api/v1/reports/{report_id}/revisions`

- Versionshistorie (Report-Revisions)

`GET /api/v1/reports/{report_id}/export-pdf`

- PDF-Export des Befunds (501 falls nicht verfuegbar)

`POST /api/v1/reports/{report_id}/check-critical`

- Prueft den gespeicherten Text auf kritische Befunde und gleicht die Alerts an: neue Befunde bekommen einen, offene Alerts ohne Befund im Text entfallen. Wiederholbar; ein unterschriebener Bericht behaelt seine Alerts
- Antwortet mit allen Alerts des Berichts

`GET /api/v1/reports/{report_id}/critical-alerts`

- Liste kritischer Alerts

`PATCH /api/v1/reports/{report_id}/critical-alerts/{alert_id}/acknowledge`

- Alert quittieren. Es zaehlt der angemeldete Benutzer; `acknowledgedBy` nur bei `AUTH_REQUIRED=false`
- `409`, wenn er schon quittiert ist

`POST /api/v1/reports/{report_id}/request-review`

- Peer Review anfordern

`GET /api/v1/reports/{report_id}/reviews`

- Peer Reviews zu einem Report

`POST /api/v1/reports/{report_id}/reviews/{review_id}/submit`

- Peer Review einreichen

## Inference

`GET /api/v1/inference/schemas`

- JSON-Schemas fuer Inference-Requests

`POST /api/v1/inference/queue`

- Job in RQ-Queue; optional multimodale Bilder (`image_urls` / `image_paths`)

`POST /api/v1/inference/localize`

- Lokalisierungs-Inferenz (Queue)

`GET /api/v1/inference/status/{job_id}`

- Status und Ergebnis (DB, Fallback RQ-Job)

## Prompts

`GET /api/v1/prompts`

- Aktive Prompt-Templates inkl. Metadaten (`editable`, `maxLength`, `allowedVariables`)

`GET /api/v1/prompts/{prompt_type}`

- Aktiver Prompt fuer `system|summary|impression`

`PUT /api/v1/prompts/{prompt_type}`

- Prompt aktualisieren (Versionierung + Aktivierung)

## QA-Regeln

`GET /api/v1/qa-rules`

- Liste der QA-Regeln

`POST /api/v1/qa-rules`

- Regel anlegen. Regeln werden zusaetzlich zu den eingebauten geprueft

`PATCH /api/v1/qa-rules/{rule_id}`

- Regel aktualisieren

`DELETE /api/v1/qa-rules/{rule_id}`

- Regel loeschen

## Report-Templates

`GET /api/v1/report-templates`

- Templates auflisten

`POST /api/v1/report-templates`

- Template anlegen

`POST /api/v1/report-templates/populate`

- Template mit Kontext befuellen

`GET /api/v1/report-templates/{template_id}/schema`

- Schema eines Templates

## Guidelines

`GET /api/v1/guidelines/search`

- Guidelines durchsuchen

`GET /api/v1/guidelines`

- Guidelines auflisten

`POST /api/v1/guidelines`

- Guideline anlegen

`PATCH /api/v1/guidelines/{guideline_id}`

- Guideline aktualisieren

`DELETE /api/v1/guidelines/{guideline_id}`

- Guideline loeschen

## Annotationen

`POST /api/v1/annotations`

- Annotation anlegen

`GET /api/v1/annotations`

- Annotationen auflisten (Filter je nach Query-Parametern)

`GET /api/v1/annotations/{annotation_id}`

- Einzelne Annotation

`PATCH /api/v1/annotations/{annotation_id}`

- Annotation aktualisieren

`DELETE /api/v1/annotations/{annotation_id}`

- Annotation loeschen

`POST /api/v1/annotations/{annotation_id}/verify`

- Annotation verifizieren

## Training / Export (Forschung)

`GET /api/v1/training/stats`

- Export-Statistiken

`POST /api/v1/training/export`

- Datenexport

`POST /api/v1/training/manifest`

- Manifest erzeugen

`GET /api/v1/training/categories`

- Kategorien fuer Training/Export

## Monitoring

`GET /api/v1/metrics`

- Metriken (Prometheus-kompatibel je nach Implementierung)

`GET /api/v1/monitoring/drift`

- Drift-Monitoring

`GET /api/v1/monitoring/drift/snapshots`

- Drift-Snapshots

## Audit

`POST /api/v1/audit-log`

- Fuer das, was nur der Client weiss: `eventType` muss `report_opened` sein, `reportId` ein vorhandener Bericht. Alles andere wird abgelehnt (`422`, `404`); alle uebrigen Events schreibt das Backend selbst
- Akteur, Studie und Zeit kommen vom Backend. `actorId`, `studyId`, `timestamp` und `metadata` werden ignoriert

`GET /api/v1/audit-log?study_id=...&report_id=...&limit=...&offset=...`

- Audit-Log lesen mit Filter und Pagination. `actor_name` ist der Benutzername zu `actor_id`
- Radiologen sehen Events zu Berichten und Studien; den Rest, etwa Logins und Konten, sehen nur Admins

## WebSocket

`WS /api/v1/ws`

- Live-Updates; bei `AUTH_REQUIRED=true` authentifiziert über das HttpOnly-Auth-Cookie. Der Query-Parameter `token` (JWT) funktioniert weiterhin, ist aber deprecated.
- Heartbeat: Der Server pingt untätige Verbindungen und schließt sie nach `WS_IDLE_TIMEOUT_SECONDS` mit Code 4408.

Siehe auch [WebSocket Events](websocket.md).
