# Backend Architektur

## Orchestrator (FastAPI)

Der Orchestrator steuert:

- Report-Erstellung und Versionierung
- ASR Trigger und Inference Pipeline
- QA Checks und Audit Logging
- DICOM SR Export (JSON oder Basic Text SR), unterschriebene Berichte auch ins PACS

### Beispiel-Endpunkte

- `POST /api/v1/reports/create`
- `GET /api/v1/reports`
- `GET /api/v1/reports/{report_id}`
- `PATCH /api/v1/reports/{report_id}`
- `POST /api/v1/reports/{report_id}/finalize`
- `POST /api/v1/reports/{report_id}/addenda`
- `GET /api/v1/reports/{report_id}/export-sr?format=json|dicom`
- `POST /api/v1/inference/queue`
- `GET /api/v1/inference/status/{job_id}`
- `GET /api/v1/audit-log`

Vollstaendige aktuelle Liste: [API Endpunkte](../api/endpoints.md).

## Implementierung im Repo

- Backend Code: `backend/`
- Docker Setup: `docker-compose.yml` (Frontend, Backend, zwei Worker, Segmenter, Redis, Postgres, Orthanc, Jaeger; `migrate` fuehrt vorher die Datenbank-Migrationen aus)
- GPU Overlay: `docker/compose/gpu.yml` (stellt das Backend auf vLLM/MedGemma + MedASR um)
- Optional ASR Overlay: `docker/compose/whisper.yml` (lokaler OpenAI-kompatibler Whisper-STT)
- ASR: `ASR_ENABLED` / `ASR_PROVIDER` (`medasr` oder `whisper` + `ASR_OPENAI_*`) oder Legacy `MEDASR_ENABLED`; Mock, wenn keines an ist, `502`, wenn der Dienst ausfaellt. Die API ruft ihn direkt auf, nicht ueber die Queue
- Impression/Inference nutzen vLLM/MedGemma bei `VLLM_ENABLED=true`. Ohne diese Einstellung liefern sie Demo-Text, der unter einem `mock-…`-Modellnamen gespeichert und in der Oberfläche gekennzeichnet wird. Ist vLLM aktiviert und fällt aus, schlägt der Job fehl; `VLLM_FALLBACK_TO_MOCK=true` setzt stattdessen den Demo-Text ein (nur für Demos)
- Queues via RQ + Redis, Ergebnisse in Postgres: `inference` (Dienst `worker`) und `segmentation` (Dienst `worker-segmentation`). `python -m app.worker` ohne Argumente bearbeitet beide
- WebSocket Status-Events werden ueber Redis PubSub an den API-Server gebridged
- Fehlgeschlagene Jobs werden erneut versucht (`QUEUE_RETRY_MAX`, dreimal nach 10, 30 und 60 Sekunden) und dann nach `failed-<queue>` verschoben, das niemand bearbeitet

## DICOM Server (Orthanc)

- DICOM C-STORE fuer Upload
- DICOMweb fuer Viewer und Services

## Inference Services

- **MedASR** oder **Whisper** (OpenAI-kompatibler HTTP-Dienst) fuer Diktat
- **MedGemma** fuer multimodale Bildanalyse und Impression
- **Segmenter** fuer 3D-Modelle und zum Rendern von CT/MR-Serien in Schichten

### Anbindung (Inference Engine)

- vLLM als GPU-Dienst mit OpenAI-kompatibler API
- MedASR als separater Service (OpenAI Audio API kompatibel)
- Multimodal Requests via `/v1/chat/completions` (Text + Bild)
- `image_urls` / `image_paths` fuer multimodale Inputs in Impression + Inference, `image_refs` in Inference
- `image_urls` sollten auf gerenderte Frames zeigen (WADO-RS `/frames/{n}/rendered`). Das Backend richtet sie auf `DICOM_WEB_BASE_URL` und ergaenzt die Orthanc-Zugangsdaten, weil vLLM sie selbst abruft. Daher nur einen vertrauenswuerdigen Modell-Server konfigurieren
- Der Modellname, den das Backend sendet (`INFERENCE_MODEL_VERSION`), und die Bildanzahl werden im Audit Log persistiert

## Datenhaltung

- PostgreSQL fuer Reports, Audit Events und Inference Jobs
- Redis fuer Queueing, WebSocket Events, Rate Limits und, fuer 5 Minuten, gerenderte Frames. Wartende Jobs enthalten den Befundtext
- Das Volume `seg-data` fuer Segmentierungen

### Freigegebene Reports

Ein freigegebener Report aendert sich nicht mehr. Alles, was in einen Report
schreibt, laedt ihn ueber `load_for_write` in `app/services/report_lock.py`; das
sperrt die Zeile (`SELECT … FOR UPDATE`). Danach wird `is_final` gefragt. Neuer
Code muss es genauso machen und die Zeile vor `add_audit_event` sperren, das
selbst eine Sperre haelt; umgekehrt droht ein Deadlock.

`report_views` haelt fest, welche Fassung des Textes jeder Benutzer zuletzt offen
hatte. `finalize` lehnt eine Fassung ab, die der Unterzeichner nicht offen hatte.
Das belegt, dass der Text auf dem Bildschirm stand, nicht dass er gelesen wurde.

Korrekturen stehen in `report_addenda`. KI-Ergebnisse bleiben in
`inference_jobs` und werden als Vorschlag angezeigt; der Text kommt in den
Report, wenn ein Mensch ihn speichert.

### Zeitstempel

Alle Zeitstempel-Spalten sind `timestamptz` und werden ueber
`app.utils.sqltypes.UTCDateTime` geschrieben und gelesen. Daraus folgen zwei
Regeln:

- **Schreiben mit `app.utils.time.utc_now()`** — liefert ein `datetime` mit
  Zeitzone in UTC. Ein String in einer Zeitstempel-Spalte loest einen Fehler
  aus. `now_iso()` ist fuer Payloads, die *keine* Spalten sind: WebSocket-
  Envelopes, JSON-Metadaten, Response-Felder ohne Modell dahinter.
- **Gelesene Werte sind immer zeitzonenbehaftet und immer UTC** — unter
  PostgreSQL wie unter SQLite. Sie lassen sich ohne Nachbearbeitung
  vergleichen und subtrahieren.

Der API-Vertrag bleibt unveraendert: Response-Felder sind als
`app.utils.time.IsoDateTime` deklariert und werden als ISO-8601-String mit
explizitem `+00:00`-Offset serialisiert — derselbe Text wie zu der Zeit, als
die Spalten `String` waren.

Bis #102 enthielten diese Spalten ISO-Strings. Vergleiche waren damit
lexikografisch, was nur solange der chronologischen Reihenfolge entspricht,
wie alle Werte in UTC, nullpadded und gleich praezise vorliegen;
Datumsarithmetik und datumsbasierte Indexe waren nicht moeglich.
