# Administration Guide

This section covers deployment, configuration, security, monitoring, and maintenance of Radiolyze
in a hospital or private cloud environment.

---

## System Requirements

### Minimum (Evaluation / CPU-only)

| Component | Requirement |
|---|---|
| CPU | 4 cores x86-64 |
| RAM | 8 GB |
| Storage | 20 GB for stack + additional space for DICOM archive |
| OS | Linux (any modern distribution) |
| Docker | Engine 24.x + Compose v2 plugin |
| Network | Ports 80/443 (UI) reachable for clients, 4242 for modalities; see [Ports](deployment.md#ports) |

### Recommended (Clinical / GPU AI)

| Component | Requirement |
|---|---|
| CPU | 8+ cores |
| RAM | 32 GB |
| GPU | NVIDIA with ≥16 GB VRAM (e.g., A100, RTX 4090) |
| Storage | 100+ GB (SSD preferred for DICOM) |
| OS | Ubuntu 22.04 LTS |
| Docker | Engine 24.x + Compose v2 + NVIDIA Container Toolkit |

---

## Deployment Modes

| Mode | Command | Use Case |
|---|---|---|
| CPU only | `docker compose up --build` | Evaluation, development |
| NVIDIA GPU | `docker compose -f docker-compose.yml -f docker/compose/gpu.yml --profile gpu up --build` | AI inference (MedGemma) |
| AMD ROCm | `docker compose -f docker-compose.yml -f docker/compose/gpu.yml -f docker/compose/rocm.yml --profile rocm up --build` | AMD GPU inference |
| Whisper ASR | `docker compose -f docker-compose.yml -f docker/compose/whisper.yml up --build` | Local voice dictation |

These start the development server for the UI. For use from other machines add
`docker/compose/prod.yml`, see [Production](deployment.md#production).

---

## Key Configuration (Environment Variables)

All commands above require a configured `.env` first — `docker-compose.yml`
declares `POSTGRES_PASSWORD`, `ORTHANC_PASSWORD`, `SEGMENTER_API_KEY`,
`JWT_SECRET_KEY` and `ADMIN_PASSWORD` as required variables and refuses to start without them, so
that no deployment ever comes up on credentials that are public in this
repository. (`cp env.dev .env` covers a throwaway local sandbox.)

Copy `env.example` to `.env` and adjust:

```bash
# AI model access (required for MedGemma)
HUGGINGFACE_HUB_TOKEN=hf_xxx

# Orthanc credentials. Never put them in a VITE_* variable: those are
# compiled into the JavaScript every visitor gets.
ORTHANC_USERNAME=orthanc
ORTHANC_PASSWORD=<openssl rand -hex 24>

# API proxy targets (local dev without Docker)
VITE_API_PROXY_TARGET=http://localhost:8000
VITE_DICOM_WEB_PROXY_TARGET=http://localhost:8042

# AI inference frame limits
VITE_INFERENCE_MAX_FRAMES_CURRENT=16
VITE_INFERENCE_MAX_FRAMES_PRIOR=8
```

---

## Security

!!! danger "Know this before going live"
    - Everyone has to log in, but there are only two roles, `radiologist` and `admin`, and **every logged-in user can open all studies**.
    - The values in `env.dev` are public. Use `env.example` with secrets of your own.
    - There is no HTTPS without `docker/compose/prod.yml`.

Step by step: [Security Hardening](security-hardening.md), background: [Security Documentation](../operations/security.md)

---

## Quick Production Checklist (minimum)

- [ ] **HTTPS** with [`prod.yml`](deployment.md#production)
- [ ] **Own secrets** in `.env` (Orthanc, PostgreSQL, JWT, segmenter, first admin)
- [ ] **Network**: only 80/443 open to clients, 4242 to the modalities
- [ ] **Backups configured and restore tested**
- [ ] **Audit log retention defined** (per local policy)
- [ ] **Monitoring + alerting** for API errors, inference failures, disk usage

For a guided baseline, start with:
- [Deployment Guide](deployment.md)
- [Security Hardening](security-hardening.md)
- [Backup & Recovery](backup-recovery.md)

---

## Service Health Checks

| Service | Check |
|---|---|
| Frontend | `curl http://localhost:5173` |
| Backend API | `curl http://localhost:8000/api/v1/health` |
| Orthanc | `curl -u "orthanc:$ORTHANC_PASSWORD" http://localhost:8042/system` |
| vLLM (MedGemma) | `curl http://localhost:8002/v1/models` |
| MedASR | `curl http://localhost:8003/health` |
| Whisper | `curl http://localhost:9000/docs` |

With `prod.yml`, check the frontend and the backend through the public address
(`https://…/api/v1/health`). Logged in, the page `/dashboard` shows all services.

Check all services at once:

```bash
docker compose ps
docker compose logs --tail 50
```

---

## DICOM Integration

### Loading Studies

Send DICOM data to Orthanc via:

- **DICOM C-STORE** — configure your modality or PACS to send to `<host>:4242` (DICOM port)
- **DICOMweb STOW-RS** — `POST http://<host>:8042/dicom-web/studies` (use Orthanc credentials)
- **Orthanc Web UI** — drag and drop at `http://<host>:8042` (use Orthanc credentials)

From other machines this needs `ORTHANC_DICOM_BIND` or `ORTHANC_HTTP_BIND`, see [Ports](deployment.md#ports).

- **Automatic seed** — public DICOM datasets on startup, outside production; `ORTHANC_SEED_MODE` in `.env` selects them

### Orthanc Configuration

`/etc/orthanc/orthanc.json` is generated at container startup from `orthanc/orthanc.json.template`,
filled in from `ORTHANC_USERNAME`/`ORTHANC_PASSWORD`/`ORTHANC_CORS_ORIGIN` in `.env` — see
[Security Hardening](security-hardening.md#orthanc). For settings beyond those three
variables, mount a custom template instead of a static file (a static file at
`/etc/orthanc/orthanc.json` would be overwritten on every start):

```yaml
volumes:
  - ./config/orthanc.json.template:/etc/orthanc/orthanc.json.template
```

See the [Orthanc documentation](https://orthanc-server.com/static.php?page=documentation) for modality routing, DICOMweb settings, and authentication.

---

## Monitoring

Key metrics are exposed at:

- **Prometheus metrics** (vLLM): `http://localhost:8002/metrics`
- **Counters as JSON** (backend): `GET /api/v1/metrics`
- **Drift monitoring**: page `/monitoring` or `GET /api/v1/monitoring/drift`
- **Traces**: Jaeger at `http://localhost:16686`
- **Audit events**: `GET /api/v1/audit-log` (radiologists see events of reports and studies, admins everything)

Full observability setup: [Observability Guide](../operations/observability.md)

---

## Backup

```bash
./scripts/backup.sh /backup
```

saves the database, the DICOM archive, the segmentations and `.env`. See
[Backup and Recovery](backup-recovery.md). Test restores at least monthly.

---

## Starting and Stopping

```bash
# Start in background
docker compose up -d

# Stop (preserves data volumes)
docker compose down

# Stop and remove volumes (DELETES ALL DATA)
docker compose down -v

# Restart a single service
docker compose restart backend
```

---

## Operations Runbook

For day-to-day operations, incidents, and common troubleshooting scenarios:
[Operations Runbook](../operations/runbook.md)
