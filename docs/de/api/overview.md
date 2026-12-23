# API Uebersicht

Die UI nutzt HTTP und WebSocket APIs:

- REST: Report Management, QA, Audit
- WebSocket: Live Updates (ASR/AI Status, UI Refresh)

## Ist-Stand (Repo)

- FastAPI Orchestrator unter `/api/v1`
- Kerndomains: Konten, Reports (inkl. Nachtraege, Revisionen, PDF/SR-Export, kritische Befunde, Peer Review), ASR, Impression (inkl. Streaming), Inference-Queue, Segmentierung, QA-Regeln, Prompts, Templates, Guidelines, Annotationen, Training-Export, Monitoring-Metriken, Audit
- WebSocket: `/api/v1/ws` (braucht ebenfalls eine Sitzung)
- CORS konfigurierbar via `CORS_ORIGINS`
- vLLM/MedASR optional; `GET /api/v1/health/detailed` prueft, welche Dienste erreichbar sind
- Multimodal: `image_urls` / `image_paths` in Impression und Inference, `image_refs` in Inference
- Vollstaendige Route-Liste: [API Endpunkte](endpoints.md); maschinenlesbar: `/openapi.json` am laufenden Backend

## Versionierung

Alle Endpunkte sollten unter `/api/v1` gefuehrt werden.

## Auth

- API: Der Login unter `/api/v1/auth/login` setzt das Session-Token (JWT) als HttpOnly-Cookie. Die Antwort enthaelt es nicht; Clients ohne Cookie-Speicher koennen es als `Authorization: Bearer` senden. `AUTH_REQUIRED` steuert, ob eine Sitzung noetig ist (Standard: ja)
- WebSocket: bei `AUTH_REQUIRED=true` ist das HttpOnly-Auth-Cookie erforderlich; der Query-Parameter `token` ist ein deprecated Fallback für Nicht-Browser-Clients und lässt sich mit `WS_ALLOW_QUERY_TOKEN=false` abschalten
- Orthanc DICOMweb: Basic Auth, `ORTHANC_USERNAME` / `ORTHANC_PASSWORD`. Browser nutzen den `/dicom-web`-Proxy, der sie fuer angemeldete Benutzer ergaenzt und nur Lesezugriffe weiterleitet
- Production: siehe [Deployment-Guide](../admin/deployment.md#produktion)
