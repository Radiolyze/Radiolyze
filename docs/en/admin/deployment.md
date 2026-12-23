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
| 80, 443 | Web server ([production](#production)) | Client workstations | open; `HTTP_BIND` restricts it |
| 5173 | Development server | — | `FRONTEND_BIND` |
| 8000 | Backend API | Frontend only (internal) | — |
| 8042 | Orthanc DICOMweb / UI | Modalities, admin workstations | `ORTHANC_HTTP_BIND` |
| 4242 | DICOM C-STORE (Orthanc) | Modalities | `ORTHANC_DICOM_BIND` |
| 5433 | PostgreSQL | Internal only | — (`POSTGRES_HOST_PORT` changes the port) |
| 6379 | Redis | Internal only | — |
| 16686, 4318 | Jaeger (traces) | Internal only | — |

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
curl -u "orthanc:$ORTHANC_PASSWORD" http://localhost:8042/system
```

Expected response from backend health:

```json
{"status": "ok"}
```

For a per-service breakdown (database, Redis, vLLM, MedASR, segmenter, Orthanc), authenticate and call `GET /api/v1/health/detailed` instead.

---

## Step 5: Verify DICOM Data

On first start, sample DICOM studies load automatically, but not with [`prod.yml`](#production). `ORTHANC_SEED_ENABLED=false` in `.env` turns that off, `ORTHANC_SEED_MODE` selects them (`minimal`, `mri`, `ct`, `multiframe`, `us`, `rg`, `compression`, `color`, `full`).

Check that studies are available:

```bash
# Count studies in Orthanc
curl -s -u "orthanc:$ORTHANC_PASSWORD" http://localhost:8042/studies | python3 -c "import sys,json; print(len(json.load(sys.stdin)), 'studies')"
```

Open the Orthanc web UI at `http://localhost:8042` to browse studies visually.

---

## Step 6: Open the Application

Navigate to `http://localhost:5173`. This is the development server. For use from
other machines set up [Production](#production).

The worklist should display the loaded studies. Click any study to open the viewer.

---

## Production Setup Checklist

Before clinical use, complete all of these:

- [ ] **Production setup with HTTPS** — see [Production](#production)
- [ ] **Own secrets in `.env`** — nothing taken over from `env.dev`
- [ ] **Accounts created** — one per person, see [Managing user accounts](#managing-user-accounts)
- [ ] **Firewall rules applied** — only expose ports 80/443 to clients; the rest is closed with `prod.yml`
- [ ] **Backup configured** — see [Backup and Recovery](backup-recovery.md)
- [ ] **Monitoring set up** — see [Observability Guide](../operations/observability.md)
- [ ] **Security hardening complete** — see [Security Hardening](security-hardening.md)

---

## Production

`docker/compose/prod.yml` turns the setup into one for clinical networks: the
built web app behind nginx with HTTPS instead of the development server, services
that start again after a crash or a reboot, no demo studies, and only the web
server open to other machines.

**1. Certificate.** Put it into `certs/` as `fullchain.pem` and `privkey.pem`,
as files, not as links. It comes from your institution's PKI or, for a server
that can be reached from the internet, from Let's Encrypt.

**2. Settings** in `.env`, in addition to the secrets from step 2:

```bash
COMPOSE_FILE=docker-compose.yml:docker/compose/prod.yml
# With a GPU:
# COMPOSE_FILE=docker-compose.yml:docker/compose/gpu.yml:docker/compose/prod.yml
# COMPOSE_PROFILES=gpu

ORTHANC_DICOM_BIND=10.1.2.3   # address of this server in the network of the modalities
```

**3. Start and check:**

```bash
docker compose up --build -d
curl https://radiolyze.yourhospital.example/api/v1/health   # {"status":"ok"}
```

The backend refuses to start with a weak `JWT_SECRET_KEY`, and as long as an
admin still has the password `admin`. It no longer listens on
`localhost:8000`; use the public address instead.

### Renewing the certificate

Replace the files in `certs/`, then:

```bash
docker compose exec frontend nginx -s reload
```

With Certbot, `certbot certonly --webroot -w /opt/radiolyze/certs/acme -d <name>`
works while Radiolyze runs. Copy the files and reload in a `--deploy-hook`. For
the very first certificate use `--standalone` before the first start.

### Behind a proxy of your own

If another proxy already terminates TLS, leave the certificate out and tell nginx
whom to believe about the address of the client:

```bash
TLS_CERT_PATH=
HTTP_BIND=127.0.0.1
HTTP_PORT=8080
HTTPS_PORT=8443               # unused
TRUSTED_PROXIES=172.16.0.0/12 # a proxy on the same host arrives from Docker's network
```

```nginx
location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    client_max_body_size 30m;
    proxy_read_timeout 300s;
}
```

Users then still have to come in over HTTPS, because the session cookie is only
sent there.

### Moving an existing installation

The data stays, because the volumes are the same.

1. [Back up](backup-recovery.md).
2. Change the admin password if it is still `admin`, see
   [Managing user accounts](#managing-user-accounts).
3. Set `COMPOSE_FILE` as above. Remove `NGINX_SERVER_NAME` and `ENABLE_HSTS`;
   nginx sends HSTS by itself. `docker/compose/tls.yml` no longer exists.
4. `docker compose up --build -d --remove-orphans`
5. Delete the demo studies in Orthanc's own interface if they were loaded.

---

## Managing user accounts

The first start creates one admin from `ADMIN_USERNAME` / `ADMIN_PASSWORD`.
Changing these in `.env` later has no effect. There is no user interface for
accounts yet, so use the API. The roles are `radiologist` (reporting) and `admin`
(also accounts, QA rules, prompts, guidelines, training export and the whole audit log):

```bash
API=http://localhost:8000/api/v1/auth
curl -c cookies.txt -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"<current>"}' $API/login

# Change your own password (at least 12 characters)
curl -b cookies.txt -c cookies.txt -H 'Content-Type: application/json' \
  -d '{"current_password":"<current>","new_password":"<new>"}' $API/me/password

# Create an account
curl -b cookies.txt -H 'Content-Type: application/json' \
  -d '{"username":"<name>","password":"<initial>","role":"radiologist"}' $API/users

# Find a user's id, then disable the account or reset its password
curl -b cookies.txt $API/users
curl -b cookies.txt -X PATCH -H 'Content-Type: application/json' \
  -d '{"is_active":false}' $API/users/<id>
curl -b cookies.txt -X PATCH -H 'Content-Type: application/json' \
  -d '{"password":"<new>"}' $API/users/<id>

rm cookies.txt
```

With `ENVIRONMENT=production` the cookie is only sent over HTTPS; use the
public `https://` address instead of `localhost:8000` there. Disabling an account
and changing a password take effect at once, including for sessions that are
already open.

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

Make a [backup](backup-recovery.md) first. Use the same overlay files as during the
initial deployment; with `COMPOSE_FILE` in `.env` that happens by itself. With
`prod.yml` use the public address for the health check.

Database migrations run automatically: the service `migrate` applies them before
backend and workers start (`docker compose logs migrate`).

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
docker compose logs orthanc-seeder
# Load them again:
docker compose up orthanc-seeder
```

**GPU not detected:**
See [GPU Setup Guide](gpu-setup.md#troubleshooting).
