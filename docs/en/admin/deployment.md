# Deployment Guide

This guide covers a complete Radiolyze installation — from server preparation to a running, verified system.
Read [System Requirements](index.md#system-requirements) first to ensure your hardware qualifies.

---

## Prerequisites

### Software

| Component | Minimum version | Installation |
|---|---|---|
| Docker Engine | 24.x | [docs.docker.com/engine/install](https://docs.docker.com/engine/install/) |
| Docker Compose plugin | v2.x | Included with Docker Desktop; for Linux: `sudo apt install docker-compose-plugin` |
| Git | Any recent | `sudo apt install git` |

Verify:

```bash
docker --version
docker compose version
git --version
```

### For GPU inference (NVIDIA)

| Component | Requirement |
|---|---|
| NVIDIA GPU | ≥16 GB VRAM (A100, RTX 4090, etc.) |
| NVIDIA Driver | 535+ (check: `nvidia-smi`) |
| NVIDIA Container Toolkit | See [GPU Setup Guide](gpu-setup.md) |

### Ports

Ensure these ports are available and, if needed, opened in your firewall:

| Port | Service | Open to | Opened with |
|---|---|---|---|
| 5173 | Frontend UI (dev) or 80/443 (prod) | Client workstations | `FRONTEND_BIND` (80/443: TLS overlay) |
| 8000 | Backend API | Frontend only (internal) | — |
| 8042 | Orthanc DICOMweb / UI | Modalities, admin workstations | `ORTHANC_HTTP_BIND` |
| 4242 | DICOM C-STORE (Orthanc) | Modalities | `ORTHANC_DICOM_BIND` |
| 5432 | PostgreSQL | Internal only | — |
| 6379 | Redis | Internal only | — |

Out of the box every port listens on `127.0.0.1` only, so the stack is not
reachable from other machines. Open what you need in `.env`, e.g.
`ORTHANC_DICOM_BIND=0.0.0.0` for the modalities.

---

## Step 1: Clone the Repository

```bash
git clone https://github.com/radiolyze/radiolyze.git
cd radiolyze
```

---

## Step 2: Configure Environment

```bash
cp env.example .env
```

Edit `.env` with your settings. The five secrets below are **required** —
`docker-compose.yml` has no defaults for them and refuses to start (naming the
missing variable) rather than bringing the stack up on credentials that are
public in this repository:

```bash
# Required secrets — generate real values, e.g. `openssl rand -hex 32`
POSTGRES_PASSWORD=...
ORTHANC_PASSWORD=...          # also the DICOMweb credentials for backend/worker/segmenter
SEGMENTER_API_KEY=...         # shared secret between backend/worker and the segmenter
JWT_SECRET_KEY=...            # >= 32 chars; signs the auth cookie
ADMIN_PASSWORD=...            # >= 12 chars; first login (ADMIN_USERNAME, default `admin`)

# Production hardening
ENVIRONMENT=production        # makes the backend reject a weak JWT_SECRET_KEY at startup
CORS_ORIGINS=https://radiolyze.example.com
ORTHANC_CORS_ORIGIN=https://radiolyze.example.com

# Required for MedGemma (obtain at huggingface.co)
HUGGINGFACE_HUB_TOKEN=hf_xxxxxxxxxxxxxxxx
```

DICOMweb credentials are never handed to the browser: the frontend reaches
Orthanc through the nginx `/dicom-web/` proxy, which injects Basic Auth from
`DICOM_WEB_PROXY_USERNAME` / `DICOM_WEB_PROXY_PASSWORD` server-side.
The proxy only forwards read requests (`GET`/`HEAD` on studies, series and
instances) and only for logged-in users; it asks the backend per request
(`GET /api/v1/auth/session`) and refuses while the backend is unreachable.

---

## Step 3: Choose Your Deployment Mode

=== "CPU Only (evaluation)"
    No GPU, no AI inference — suitable for evaluating the UI and DICOM workflow.

    ```bash
    docker compose up --build -d
    ```

=== "NVIDIA GPU"
    Full AI inference with MedGemma. Requires NVIDIA Container Toolkit.

    ```bash
    # Install NVIDIA Container Toolkit first (once):
    sudo ./scripts/setup-nvidia-docker.sh

    docker compose \
      -f docker-compose.yml \
      -f docker/compose/gpu.yml \
      --profile gpu \
      up --build -d
    ```

=== "AMD ROCm"
    For AMD GPU inference.

    ```bash
    DOCKER_BUILDKIT=1 docker build -f docker/Dockerfile.rocm -t vllm-rocm .

    docker compose \
      -f docker-compose.yml \
      -f docker/compose/gpu.yml \
      -f docker/compose/rocm.yml \
      --profile rocm \
      up --build -d
    ```

=== "With Whisper ASR"
    Add self-hosted speech recognition to any of the above:

    ```bash
    docker compose \
      -f docker-compose.yml \
      -f docker/compose/whisper.yml \
      up --build -d
    ```

    Combine with GPU:
    ```bash
    docker compose \
      -f docker-compose.yml \
      -f docker/compose/gpu.yml \
      -f docker/compose/whisper.yml \
      --profile gpu \
      up --build -d
    ```

---

## Step 4: Verify Services

Wait 60–120 seconds for all services to start, then check:

```bash
# All services should be "running" or "healthy"
docker compose ps

# Individual health checks:
curl http://localhost:8000/api/v1/health
curl -u orthanc:orthanc http://localhost:8042/api/system
```

Expected response from backend health:

```json
{"status": "ok"}
```

For a per-service breakdown (database, Redis, vLLM, MedASR, segmenter, Orthanc), authenticate and call `GET /api/v1/health/detailed` instead.

---

## Step 5: Verify DICOM Data

On first start, sample DICOM studies load automatically (controlled by `ORTHANC_SEED_URLS` in `.env`).

Check that studies are available:

```bash
# Count studies in Orthanc
curl -s -u orthanc:orthanc http://localhost:8042/studies | python3 -c "import sys,json; print(len(json.load(sys.stdin)), 'studies')"
```

Open the Orthanc web UI at `http://localhost:8042` to browse studies visually.

---

## Step 6: Open the Application

Navigate to `http://localhost:5173` (or your server's hostname if not on localhost).

The worklist should display the loaded studies. Click any study to open the viewer.

---

## Production Setup Checklist

Before clinical use, complete all of these:

- [ ] **TLS / HTTPS** — terminate TLS at NGINX or another reverse proxy (see below, or the [TLS overlay](#adding-https-nginx-reverse-proxy))
- [ ] **Orthanc credentials changed** — replace default `orthanc/orthanc`
- [ ] **PostgreSQL credentials changed** — set strong DB passwords in `.env`
- [ ] **JWT secrets set** — generate random secrets for token signing
- [ ] **Firewall rules applied** — only expose ports 80/443 to clients; keep 5432, 6379, 8000 internal
- [ ] **Backup configured** — see [Backup and Recovery](backup-recovery.md)
- [ ] **Monitoring set up** — see [Observability Guide](../operations/observability.md)
- [ ] **Security hardening complete** — see [Security Hardening](security-hardening.md)

---

## Adding HTTPS (NGINX Reverse Proxy)

### Option A: the built-in TLS overlay (recommended)

`docker/compose/tls.yml` adds a `reverse-proxy` service (NGINX) that
terminates HTTPS on 443, redirects 80 → 443, sends HSTS, and proxies
everything to the `frontend` service:

```bash
mkdir -p certs
# Copy/symlink your certificate here as certs/fullchain.pem + certs/privkey.pem
# (Certbot/Let's Encrypt, or your institution's PKI for air-gapped networks —
# not appropriate to run Certbot's automated HTTP-01 challenge in that case).

echo "NGINX_SERVER_NAME=radiolyze.yourhospital.example" >> .env
echo "ENABLE_HSTS=true" >> .env

docker compose -f docker-compose.yml -f docker/compose/tls.yml up --build -d
```

See `env.example` for the full list of `TLS_*` variables (cert paths, certs
directory). The overlay's NGINX config lives in
`docker/nginx-tls.conf.template`, rendered at container startup — see the
comments in that file if you need to adjust it (e.g. to point at the
production `docker/Dockerfile.frontend` image on port 8080 instead of the
Vite dev server on 5173).

### Option B: an external reverse proxy

If you'd rather run NGINX outside of Docker (e.g. a host-level install
already managing other services), point it at the stack's exposed ports
instead:

```nginx
# /etc/nginx/sites-available/radiolyze
server {
    listen 80;
    server_name radiolyze.yourhospital.example;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name radiolyze.yourhospital.example;

    ssl_certificate     /etc/ssl/certs/radiolyze.crt;
    ssl_certificate_key /etc/ssl/private/radiolyze.key;
    ssl_protocols       TLSv1.2 TLSv1.3;

    # HSTS
    add_header Strict-Transport-Security "max-age=31536000" always;

    # Frontend (dev server proxies /api and /dicom-web itself — see vite.config.ts)
    location / {
        proxy_pass http://localhost:5173;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
```

Either way, use [Certbot](https://certbot.eff.org/) for free Let's Encrypt certificates (not appropriate for air-gapped hospital networks — use your institution's PKI instead).

---

## Managing user accounts

The first start creates one admin from `ADMIN_USERNAME` / `ADMIN_PASSWORD`.
Changing these in `.env` later has no effect. There is no user interface for
accounts yet, so use the API:

```bash
API=http://localhost:8000/api/v1/auth
curl -c cookies.txt -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"<current>"}' $API/login

# Change your own password (at least 12 characters)
curl -b cookies.txt -c cookies.txt -H 'Content-Type: application/json' \
  -d '{"current_password":"<current>","new_password":"<new>"}' $API/me/password

# Find a user's id, then disable the account or reset its password
curl -b cookies.txt $API/users
curl -b cookies.txt -X PATCH -H 'Content-Type: application/json' \
  -d '{"is_active":false}' $API/users/<id>
curl -b cookies.txt -X PATCH -H 'Content-Type: application/json' \
  -d '{"password":"<new>"}' $API/users/<id>

rm cookies.txt
```

With `ENVIRONMENT=production` the cookie is only sent over HTTPS; use the
public `https://` address instead of `localhost:8000` there. Either change
takes effect at once, including for sessions that are already open.

---

## Updating Radiolyze

```bash
# Pull latest code
git pull origin main

# Rebuild and restart
docker compose up --build -d

# Verify health
docker compose ps
curl http://localhost:8000/api/v1/health
```

For GPU deployments, include the same overlay files used during initial deployment.

Database migrations run automatically on backend startup.

**Upgrading to loopback-only ports and required `ADMIN_PASSWORD`:** compose
refuses to start until `ADMIN_PASSWORD` is in `.env` (existing accounts are not
touched), all ports close to other machines until opened with the `*_BIND`
variables above, and everyone has to log in again once.

**Upgrading to the separate segmentation queue:** `docker compose up -d` starts
the new service `worker-segmentation`. With a compose file of your own, start a
second worker with `python -m app.worker segmentation`, or run the one you have
without arguments; it then works on both queues. Let running segmentations finish
before the upgrade.

**Upgrading from a pre-hardening deployment:** the backend/worker/segmenter
images now run as a non-root `appuser` (uid 1000) instead of root. If your
`seg-data` (and, for GPU segmenter deployments, `totalseg-models`) named
volumes were created by an older version of these images, they're still
owned by root and need a one-time ownership fix after pulling the new
images, before starting the containers:

```bash
docker compose run --rm --user root backend chown -R 1000:1000 /data/segmentations
# GPU segmenter only:
docker compose -f docker-compose.yml -f docker/compose/gpu.yml run --rm --user root segmenter chown -R 1000:1000 /models
```

Freshly created volumes on a new deployment don't need this — they're
populated with the correct ownership automatically.

---

## Uninstalling

```bash
# Stop and remove containers (keeps data volumes)
docker compose down

# Remove containers AND all data (IRREVERSIBLE)
docker compose down -v
docker rmi $(docker images | grep radiolyze | awk '{print $3}')
```

---

## Troubleshooting First-Run Issues

**Services not starting:**
```bash
docker compose logs --tail=50 <service-name>
# e.g.: docker compose logs --tail=50 backend
```

**Port conflicts:**
```bash
sudo lsof -i :5173   # or 8000, 8042
```

**No studies in worklist after startup:**
```bash
docker compose logs backend | grep -i seed
# Restart backend if seed failed:
docker compose restart backend
```

**GPU not detected:**
See [GPU Setup Guide](gpu-setup.md#troubleshooting).
