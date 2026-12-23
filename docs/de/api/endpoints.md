# API Endpunkte (Ist)

Alle Routen liegen unter dem FastAPI-Orchestrator mit Praefix `/api/v1`. Die maschinenlesbare OpenAPI-Spezifikation steht unter `/openapi.json` am Backend-Port (8000, mit `prod.yml` nicht veroeffentlicht).

Ohne Hinweis braucht eine Route die Rolle `radiologist` oder `admin`; "jede Sitzung" heisst jeder angemeldete Benutzer, "Admin" nur Admins.

## Health

`GET /api/v1/health`

- Flacher, öffentlicher Liveness-Check (`{"status": "ok"}`). Keine Auth, keine Downstream-Aufrufe — wird vom Docker-Healthcheck und dem Deployment-Smoke-Test genutzt.

`GET /api/v1/health/detailed`

- Authentifizierter Deep-Readiness-Check: Aufschlüsselung pro Service (Datenbank, Redis, optional vLLM, MedASR, Segmenter, Orthanc), parallel geprüft.

## Auth

`POST /api/v1/auth/login`

- Login, setzt das Session-Token als HttpOnly-Cookie
- `401` bei falschen Zugangsdaten, `403` bei deaktiviertem Konto, `429` nach 5 Versuchen pro Minute fuer ein Konto von einer Adresse

`POST /api/v1/auth/logout`

- Loescht das Cookie

`GET /api/v1/auth/me`

- Aktueller Benutzer (jede Sitzung)

`POST /api/v1/auth/users`

- Benutzer anlegen (Admin): `username`, `password`, `role` (`radiologist` oder `admin`, Standard `radiologist`); Passwoerter brauchen 12 Zeichen und hoechstens 72 Bytes. `409`, wenn der Name vergeben ist

`GET /api/v1/auth/users`

- Benutzer auflisten (Admin)

`PATCH /api/v1/auth/users/{user_id}`

- Passwort zuruecksetzen und/oder `is_active` setzen (Admin); beendet offene Sitzungen des Benutzers. `409`, wenn man sich selbst deaktivieren will

`POST /api/v1/auth/me/password`

- Eigenes Passwort aendern: `current_password`, `new_password` (jede Sitzung); beendet alle anderen eigenen Sitzungen

`GET /api/v1/auth/session`

- `204` bei gueltiger Sitzung, sonst `401`/`403`. Wird von den Reverse Proxies gefragt, bevor sie eine `/dicom-web`-Anfrage weiterleiten

Jede Route ausser Health-Check, Login und Logout braucht eine Sitzung. Auth-Verhalten: Umgebungsvariable `AUTH_REQUIRED` (Standard `true`). Bei `false` werden Rollen-Checks fuer die Entwicklung umgangen.

## Reports

`POST /api/v1/reports/create`

- Erstellt einen Report zu `study_id` und `patient_id`, optional mit `report_id`

`GET /api/v1/reports?status=...&limit=...&offset=...`

- Listet Reports, optional Status-Filter

`GET /api/v1/reports/by-patient/{patient_id}`

- Reports eines Patienten, neueste zuerst

`GET /api/v1/reports/{report_id}`

- Report inkl. Status und Inhalte; die Version steht auch im `ETag`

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

- Audio-Upload (multipart: `file`, optional `report_id`, optional `language` als BCP-47/ISO-Hint z.B. `de-DE`); MedASR oder konfigurierbarer OpenAI-Audio-kompatibler Dienst, Mock bei abgeschaltetem ASR
- `413` ueber `ASR_MAX_FILE_SIZE` (25 MB), `502`, wenn der ASR-Dienst scheitert. Das Transkript wird zurueckgegeben, nicht in den Report geschrieben

`POST /api/v1/reports/generate-impression`

- KI-Impression; vLLM wenn aktiviert, sonst Mock. Der Text ist ein Vorschlag und wird nicht in den Report geschrieben
- `400` bei einem Eintrag in `image_paths` ausserhalb von `IMAGE_STORAGE_DIR` und `/tmp/dicom`, `502`, wenn das Modell scheitert

`POST /api/v1/reports/stream-impression`

- Dasselbe als Server-Sent Events: eine `data:`-Zeile pro Token, am Ende `data: [DONE]`. Scheitert das Modell, endet der Stream nur; `image_paths` und `report_id` werden ignoriert

`POST /api/v1/reports/qa-check`

- QA-Pruefungen. Aktualisiert `qa_status` / `qa_warnings`, wenn `report_id` gesetzt, der Report nicht freigegeben und der Text der gespeicherte ist

`GET /api/v1/reports/{report_id}/revisions`

- Versionshistorie: der Text vor jeder Aenderung, neueste zuerst

`POST /api/v1/reports/{report_id}/comparisons`

- Haelt fest, mit welcher Voruntersuchung der Report verglichen wird: `priorStudyUid`, optional `priorSeriesUid`, `timeDeltaDays`

`GET /api/v1/reports/{report_id}/comparisons`

- Die zu einem Report festgehaltenen Voruntersuchungen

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

- Peer Review einreichen: `reviewComment`, `decision` (`agree`, `disagree`, `revise`). `409`, wenn er schon abgeschlossen ist

## Inference

`GET /api/v1/inference/schemas`

- JSON-Schemas der KI-Ausgaben und deren Version (jede Sitzung)

`POST /api/v1/inference/queue`

- Job in RQ-Queue: `findings_text` und/oder Bilder (`image_urls`, `image_paths`, `image_refs`); ohne beides `422`

`POST /api/v1/inference/localize`

- Befundrahmen auf einem Bild (`image_ref`). `422`, wenn dessen Modalitaet angegeben und nicht CR/DX ist

`POST /api/v1/inference/volume`

- Analyse einer CT/MR-Serie: `study_uid`, `series_uid`, optional `max_slices` (1–85), `window_preset`, `strategy`. Der Segmenter rendert die Schichten

`POST /api/v1/inference/comparison`

- Aktuelle Serie gegen eine fruehere: `study_uid`, `series_uid`, `prior_study_uid`, `prior_series_uid`

`GET /api/v1/inference/status/{job_id}`

- Status (`queued`, `started`, `finished`, `failed`) und Ergebnis (jede Sitzung)

Die vier Queue-Routen antworten mit `404` bei unbekannter `report_id` und mit `409`, wenn die Bilder zu einer anderen Studie gehoeren als der Report.

## Segmentierung

`POST /api/v1/segmentation/jobs`

- Segmentierung starten: `study_uid`, `series_uid`, `preset` (`bone` oder `total`); antwortet mit `202` und der `job_id`

`GET /api/v1/segmentation/jobs/{job_id}`

- Status, Fortschritt und nach Abschluss das Manifest (jede Sitzung)

`GET /api/v1/segmentation/jobs/{job_id}/manifest`

- Labels mit Volumina und Download-URLs (jede Sitzung); `409`, bis der Job fertig ist

`GET /api/v1/segmentation/jobs/{job_id}/mesh/{label_id}?format=glb|vtp`

- Oberflaechennetz eines Labels (jede Sitzung)

`GET /api/v1/segmentation/jobs/{job_id}/mask/{label_id}`

- NIfTI-Maske eines Labels (jede Sitzung)

`POST /api/v1/segmentation/jobs/{job_id}/push-to-pacs`

- DICOM SEG in Orthanc ablegen. `409`, wenn der Job nicht fertig ist oder kein DICOM SEG hat

`DELETE /api/v1/segmentation/jobs/{job_id}`

- Job samt Dateien loeschen; eine laufende Berechnung wird gestoppt

## Prompts

`GET /api/v1/prompts`

- Aktive Prompt-Templates inkl. Metadaten (`editable`, `maxLength`, `allowedVariables`); jede Sitzung

`GET /api/v1/prompts/{prompt_type}`

- Aktiver Prompt fuer `system|summary|impression|comparison` (jede Sitzung)

`PUT /api/v1/prompts/{prompt_type}`

- Prompt aktualisieren (Admin; Versionierung + Aktivierung). `403`, wenn `PROMPT_CONFIG_ENABLED` aus ist, `400` bei unbekannter Variable

## QA-Regeln

`GET /api/v1/qa-rules`

- Liste der QA-Regeln (jede Sitzung); `activeOnly=true` laesst inaktive weg

`POST /api/v1/qa-rules`

- Regel anlegen (Admin). Regeln werden zusaetzlich zu den eingebauten geprueft

`PATCH /api/v1/qa-rules/{rule_id}`

- Regel aktualisieren (Admin)

`DELETE /api/v1/qa-rules/{rule_id}`

- Regel loeschen (Admin)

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

- Textsuche in Titel, Text und Schlagworten (`q`, `category`, `limit`); jede Sitzung

`GET /api/v1/guidelines/semantic-search`

- Dasselbe nach Bedeutung, wenn `EMBEDDING_BASE_URL` gesetzt ist; sonst Textsuche (jede Sitzung)

`GET /api/v1/guidelines`

- Aktive Guidelines auflisten (jede Sitzung)

`POST /api/v1/guidelines`

- Guideline anlegen (Admin)

`PATCH /api/v1/guidelines/{guideline_id}`

- Guideline aktualisieren (Admin)

`DELETE /api/v1/guidelines/{guideline_id}`

- Guideline loeschen (Admin)

## Annotationen

`POST /api/v1/annotations`

- Annotation anlegen

`GET /api/v1/annotations`

- Annotationen auflisten; Filter `study_id`, `series_id`, `category`, `verified_only`, dazu `limit` und `offset`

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

- Export-Statistiken (jede Sitzung)

`POST /api/v1/training/export`

- Datenexport als ZIP (Admin). Alle Bilder eines Patienten liegen auf einer Seite des Splits. Mit `anonymize` (Standard) werden IDs zu Pseudonymen und Notizen weggelassen, siehe [Datenschutz](../compliance/datenschutz.md#dicom-anonymisierung)

`POST /api/v1/training/manifest`

- Manifest erzeugen (Admin)

`GET /api/v1/training/categories`

- Annotationskategorien mit Anzahl (jede Sitzung)

## Monitoring

`GET /api/v1/metrics`

- Zaehler als JSON: Reports nach Status, QA-Status, KI-Jobs nach Status, Audit-Events, gescheiterte Jobs pro Queue. Kein Prometheus-Format

`GET /api/v1/monitoring/drift`

- Drift-Bericht (`window_days`, `baseline_days`); `persist=true` speichert ihn als Snapshot

`GET /api/v1/monitoring/drift/snapshots`

- Drift-Snapshots

## Audit

`POST /api/v1/audit-log`

- Fuer das, was nur der Client weiss: `eventType` muss `report_opened` sein, `reportId` ein vorhandener Bericht. Alles andere wird abgelehnt (`422`, `404`); alle uebrigen Events schreibt das Backend selbst
- Akteur, Studie und Zeit kommen vom Backend. `actorId`, `studyId`, `timestamp` und `metadata` werden ignoriert

`GET /api/v1/audit-log?study_id=...&report_id=...&limit=...&offset=...`

- Audit-Log lesen mit Filter und Pagination. `actor_name` ist der Benutzername zu `actor_id`
- Radiologen sehen Events zu Berichten und Studien; den Rest, etwa Logins und Konten, sehen nur Admins

`GET /api/v1/audit-log/verify`

- Rechnet die Hash-Kette nach (Admin): `valid`, `brokenSeqs`, `eventsChecked`

## WebSocket

`WS /api/v1/ws`

- Live-Updates; bei `AUTH_REQUIRED=true` authentifiziert über das HttpOnly-Auth-Cookie. Der Query-Parameter `token` (JWT) funktioniert weiterhin, ist aber deprecated.
- Heartbeat: Der Server pingt untätige Verbindungen und schließt sie nach `WS_IDLE_TIMEOUT_SECONDS` mit Code 4408.

Siehe auch [WebSocket Events](websocket.md).
