# API Overview

The UI uses HTTP and WebSocket APIs:

- REST: report management, QA, audit
- WebSocket: live updates (ASR/AI status, UI refresh)

## Current State (Repo)

- FastAPI orchestrator at `/api/v1`
- Core domains: accounts, reports (including addenda, revisions, PDF/SR export, critical findings, peer review), ASR, impression (including streaming), inference queue, segmentation, QA rules, prompts, templates, guidelines, annotations, training export, monitoring metrics, audit
- WebSocket: `/api/v1/ws` (needs a session, too)
- CORS configurable via `CORS_ORIGINS`
- vLLM/MedASR optional; `GET /api/v1/health/detailed` checks which services are reachable
- Multimodal: `image_urls` / `image_paths` in impression and inference, `image_refs` in inference
- Full route list: [API Endpoints](endpoints.md); machine-readable: `/openapi.json` on the running backend

## Versioning

All endpoints should be served under `/api/v1`.

## Auth

- API: login at `/api/v1/auth/login` sets the session token (JWT) as an HttpOnly cookie. The answer does not contain it; clients without a cookie store may send it as `Authorization: Bearer`. `AUTH_REQUIRED` controls whether a session is needed (default: yes)
- WebSocket: when `AUTH_REQUIRED=true`, the HttpOnly auth cookie is required; the `token` query parameter is a deprecated fallback for non-browser clients and can be switched off with `WS_ALLOW_QUERY_TOKEN=false`
- Orthanc DICOMweb: basic auth, `ORTHANC_USERNAME` / `ORTHANC_PASSWORD`. Browsers use the `/dicom-web` proxy, which adds it for logged-in users and forwards only reads
- Production: see the [Deployment Guide](../admin/deployment.md#production)
