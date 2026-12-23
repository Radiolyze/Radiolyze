# Setup

## Prerequisites

- Docker with Compose v2
- For the frontend outside Docker: Node.js 22.12+ and npm
- For the backend outside Docker: Python 3.11+

## Docker (recommended)

```bash
cp env.dev .env          # once: credentials are required variables, not defaults
docker compose up --build
```

### GPU Stack (vLLM + MedASR)

```bash
docker compose -f docker-compose.yml -f docker/compose/gpu.yml --profile gpu up --build
```

### Optional: Whisper ASR (OpenAI-compatible, multilingual)

Instead of MedASR (GPU), a local **faster-whisper** server (`hwdsl2/whisper-server`) can be used. Start the stack with the overlay:

```bash
docker compose -f docker-compose.yml -f docker/compose/whisper.yml up --build
```

The service runs on port **9000** (host). On the first start, the image downloads the selected model (default `base` via `WHISPER_MODEL`); this may take a few minutes.

Combining with the GPU overlay (order: GPU first, then Whisper, so that the ASR environment from `docker/compose/whisper.yml` takes precedence):

```bash
docker compose -f docker-compose.yml -f docker/compose/gpu.yml -f docker/compose/whisper.yml --profile gpu up --build
```

The overlay sets the backend variables (`ASR_PROVIDER=whisper` and others, see [ASR Providers](asr-providers.md)). `WHISPER_MODEL`, `WHISPER_LANGUAGE`, `WHISPER_DEVICE` and `WHISPER_COMPUTE_TYPE` can be set in `.env`.

### GPU Stack (AMD ROCm)

```bash
DOCKER_BUILDKIT=1 docker build -f docker/Dockerfile.rocm -t vllm-rocm .
docker compose -f docker-compose.yml -f docker/compose/gpu.yml -f docker/compose/rocm.yml --profile rocm up --build
```

- ROCm device mounts: `/dev/kfd` and `/dev/dri`
- Optional build arg: `PYTORCH_ROCM_ARCH` (e.g. `gfx1100`, `gfx90a`, `gfx942`)

#### Source Build (ROCm)

```bash
git clone https://github.com/vllm-project/vllm.git
cd vllm
export PYTORCH_ROCM_ARCH=gfx1100
export VLLM_TARGET_DEVICE=rocm
pip install -r requirements/rocm.txt
pip install -e . --no-build-isolation
```

### Addresses

- Frontend: http://localhost:5173 (`admin` / `admin`)
- Backend: http://localhost:8000/api/v1/health
- Orthanc UI: http://localhost:8042
- DICOMweb: http://localhost:8042/dicom-web

Orthanc login (local):

- User: `orthanc`
- Password: `orthanc`

On the first start, demo studies are loaded automatically (`ORTHANC_SEED_MODE`).

## Frontend Env (optional)

- `VITE_INFERENCE_MAX_FRAMES_CURRENT` (default: 16)
- `VITE_INFERENCE_MAX_FRAMES_PRIOR` (default: 8)
- `VITE_INFERENCE_MAX_FRAMES` (legacy fallback)
- `VITE_USE_MOCK_QUEUE=true` (worklist with built-in demo cases instead of the PACS)
- `VITE_ALLOW_MOCK_FALLBACK=true` (demo data when a service does not answer; for development only)
- `VITE_DEBUG_CORNERSTONE=true` (viewer debug logs)

## Install

```bash
npm install
```

## Dev Server

```bash
npm run dev
```

It passes `/api` and `/dicom-web` on. Outside Docker, set the targets and Orthanc's
credentials in `.env`: `VITE_API_PROXY_TARGET`, `VITE_DICOM_WEB_PROXY_TARGET`,
`DICOM_WEB_PROXY_USERNAME`, `DICOM_WEB_PROXY_PASSWORD` (see `env.example`).

## Backend

```bash
cd backend
pip install -r requirements.txt -r requirements-dev.txt
uvicorn app.main:app --reload
```

Without `DATABASE_URL` it uses the SQLite file `app.db` and creates the tables itself. AI jobs need Redis (`REDIS_URL`) and a worker: `python -m app.worker`.

## Build

```bash
npm run build
```

## Code Quality

```bash
npm run typecheck      # TypeScript; the build does not check types
npm run lint           # ESLint
npm run format          # Prettier — write
npm run format:check    # Prettier — check only (used in CI)
```

Optional: install [pre-commit](https://pre-commit.com/) to run ruff/ruff-format (backend, segmenter) and eslint/prettier via lint-staged (frontend) automatically on `git commit`:

```bash
pip install pre-commit
pre-commit install
```
