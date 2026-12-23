# Radiolyze

Radiology workflow system with AI-assisted report generation, DICOM viewer, speech recognition, and audit logging.

> **IMPORTANT — Research & teaching only (NOT a medical device)**
>
> Radiolyze is **NOT a certified / approved medical device** and is **NOT intended for clinical use or diagnostic purposes**.
> It is provided **exclusively for research and education** (use only with anonymised or synthetic data).
>
> See the documentation disclaimer: `docs/en/legal/disclaimer.md` (EN) / `docs/de/legal/disclaimer.md` (DE).

## Features

- **DICOM Viewer**: Cornerstone.js-based stack viewer with tools (zoom, pan, windowing, measurements), series navigation, and prior studies comparison
- **AI Reporting**: MedGemma drafts findings and impressions from images and text, on request; a person decides what enters the report
- **Speech Input (ASR)**: MedASR or Whisper for medical dictation; the text appears when the recording is stopped
- **QA Checks**: Rule-based checks before sign-off, extendable with your own rules; critical findings have to be acknowledged
- **Signed Reports**: A finalized report cannot be edited, only supplemented by signed addenda
- **Templates & Guidelines**: Built-in section templates and a searchable guidelines panel
- **Audit Logging**: Report, AI, and account events in a hash chain that makes later changes detectable
- **DICOM SR Export**: Structured reports as JSON or DICOM SR; exporting a signed report as DICOM SR also stores it in the PACS
- **Batch Processing**: Overview of all reports with bulk approval and export
- **3D Tissue Segmentation**: meshes from CT volumes via the `segmenter` microservice (bone threshold, or multi-organ via TotalSegmentator in the GPU images) + interactive vtk.js mesh viewer with per-tissue toggles — see `docs/en/components/segmenter.md`.

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                         Frontend (React)                        │
│  ┌──────────────┐  ┌─────────────────┐  ┌────────────────────┐  │
│  │ Left Sidebar │  │  DICOM Viewer   │  │    Right Panel     │  │
│  │ Patient/Queue│  │  Cornerstone.js │  │ Findings/QA/Export │  │
│  └──────────────┘  └─────────────────┘  └────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
                              │
                    WebSocket + REST API
                              │
┌─────────────────────────────────────────────────────────────────┐
│                    Backend (FastAPI Orchestrator)               │
│  Reports │ Inference Queue │ Audit Log │ SR Export │ WebSocket  │
└─────────────────────────────────────────────────────────────────┘
        │                │                │
   ┌────┴────┐     ┌─────┴─────┐    ┌─────┴─────┐
   │ Postgres│     │Redis + RQ │    │  Orthanc  │
   │ Reports │     │  Worker   │    │ Mini-PACS │
   └─────────┘     └───────────┘    └───────────┘
                         │
              ┌──────────┴──────────┐
              │    GPU Services     │
              │ vLLM + MedGemma     │
              │ MedASR / Whisper    │
              └─────────────────────┘
```

## Tech Stack

**Frontend**
- React 19 + TypeScript
- Vite (Build & Dev Server)
- shadcn/ui + Tailwind CSS
- Cornerstone.js (DICOM Rendering)
- i18next (Internationalisation)

**Backend**
- FastAPI (REST API + WebSocket)
- PostgreSQL (Reports, Audit Events)
- Redis + RQ (Job Queue)
- pydicom (DICOM SR)

**DICOM / PACS**
- Orthanc (Mini-PACS, DICOMweb Provider)

**AI Services (optional)**
- vLLM with MedGemma (multimodal analysis)
- MedASR (speech recognition)
- Whisper (self-hosted STT alternative)
- Segmenter (FastAPI + SimpleITK + trimesh, TotalSegmentator in the GPU images)

## Quick Start

### Docker (recommended)

```bash
# Once: local dev credentials. docker-compose.yml declares every credential as
# a required variable, so it refuses to start rather than falling back to
# well-known defaults. For a real deployment write your own .env from
# env.example instead — the values in env.dev are public.
cp env.dev .env

docker compose up --build
```

### With GPU (NVIDIA CUDA)

**Prerequisite**: NVIDIA Container Toolkit must be installed.

```bash
# Set up NVIDIA Container Toolkit (once):
sudo ./scripts/setup-nvidia-docker.sh

# Create .env file (see env.example)
# Set HUGGINGFACE_HUB_TOKEN

docker compose -f docker-compose.yml -f docker/compose/gpu.yml --profile gpu up --build
```

### With GPU (AMD ROCm)

```bash
DOCKER_BUILDKIT=1 docker build -f docker/Dockerfile.rocm -t vllm-rocm .
docker compose -f docker-compose.yml -f docker/compose/gpu.yml -f docker/compose/rocm.yml --profile rocm up --build
```

### With Whisper ASR

```bash
docker compose -f docker-compose.yml -f docker/compose/whisper.yml up --build
```

## Local Development

**Prerequisites**: Node.js 22+, npm

```bash
# Install dependencies
npm install

# Start development server
npm run dev
```

Start the backend separately (requires Python 3.11+, Redis, PostgreSQL):

```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload
```

## Troubleshooting: Cornerstone WASM codecs

If only specific studies fail in the viewer (for example JPEG2000/JPEG-LS/HTJ2K encoded data), check for these console errors:

- `WebAssembly: Response has unsupported MIME type 'text/html' expected 'application/wasm'`
- `failed to match magic number`
- `Error executing method 'decodeTask' on worker 'dicomImageLoader'`

### Quick diagnosis

1. Open browser DevTools > Network and filter by `wasm`.
2. Reload the failing study.
3. Verify all codec files under `/workers/*.wasm` return:
   - `HTTP 200`
   - `Content-Type: application/wasm`
   - binary response body (not HTML fallback page)

### Recovery steps

```bash
# Rebuild worker bundle and codec assets
npm run bundle:worker

# Restart dev server
npm run dev
```

Then hard-reload in the browser (`Ctrl+Shift+R`) with cache disabled in DevTools.

## URLs (local development)

| Service      | URL                                    |
| ------------ | -------------------------------------- |
| Frontend     | http://localhost:5173                  |
| Backend API  | http://localhost:8000/api/v1/health    |
| Orthanc UI   | http://localhost:8042                  |
| DICOMweb     | http://localhost:8042/dicom-web        |

**Logins** (local development, from `env.dev`): Radiolyze `admin` / `admin`, Orthanc `orthanc` / `orthanc`

Sample DICOM data is loaded automatically on first start.
`ORTHANC_SEED_ENABLED=false` in `.env` turns that off.

For use from other machines, with HTTPS and without demo data, see
[Production](docs/en/admin/deployment.md#production).

## Configuration

Environment variables in `.env` (template: `env.example`):

```bash
# Hugging Face token for MedGemma
HUGGINGFACE_HUB_TOKEN=hf_xxx

# Proxy targets for local development without Docker
VITE_API_PROXY_TARGET=http://localhost:8000
VITE_DICOM_WEB_PROXY_TARGET=http://localhost:8042

# DICOMweb credentials, used by the dev-server proxy only. Never put them in a
# VITE_* variable: those are compiled into the JavaScript every visitor gets.
DICOM_WEB_PROXY_USERNAME=orthanc
DICOM_WEB_PROXY_PASSWORD=orthanc

# Inference frame sampling
VITE_INFERENCE_MAX_FRAMES_CURRENT=16
VITE_INFERENCE_MAX_FRAMES_PRIOR=8
```

## Tests

```bash
# Frontend tests
npm run test

# Lint
npm run lint

# Backend smoke test against a running stack, with the password from .env
ADMIN_PASSWORD=admin ./scripts/smoke-backend.sh
```

## Pages / Routes

| Route         | Description                                     |
| ------------- | ----------------------------------------------- |
| `/login`      | Login                                           |
| `/`           | Main workspace (viewer + reporting)             |
| `/batch`      | All reports, with bulk approval and export      |
| `/history`    | Audit log                                       |
| `/training`   | Training data export                            |
| `/dashboard`  | Service status and counters                     |
| `/monitoring` | Drift monitoring                                |
| `/settings`   | User settings and prompts                       |

## Docker Directory

```
docker/
├── Dockerfile.frontend     # Production build (nginx)
├── Dockerfile.dev          # Dev container (Vite HMR)
├── Dockerfile.rocm         # AMD ROCm vLLM build
├── nginx/                  # Its configuration
└── compose/
    ├── prod.yml            # Production: HTTPS, restarts, no demo data
    ├── gpu.yml             # NVIDIA GPU overlay
    ├── rocm.yml            # AMD ROCm overlay
    └── whisper.yml         # Whisper ASR overlay
```

## Compliance (EU AI Act)

Nobody has assessed Radiolyze's compliance. A conformity assessment and a legal and clinical evaluation have not been done; they are the job of the manufacturer or operator.

These functions are meant to support the requirements for high-risk AI:

- **Art. 12**: Audit log of AI jobs, report changes, and approvals
- **Art. 13**: Status, model name, and prompt version of every AI result in the UI
- **Art. 14**: AI text is a suggestion; signing takes a person who has opened the report
- **Art. 15**: A failed AI job shows as failed; reporting works without AI

Details: `docs/en/compliance/`

## Documentation

Markdown sources are in `docs/`. Build the static site with [MkDocs Material](https://squidfunk.github.io/mkdocs-material/):

```bash
pip install -r docs/requirements.txt
python3 -m mkdocs serve    # local with live reload
python3 -m mkdocs build --strict   # output to site/
```

- [Architecture Overview](docs/en/architecture/overview.md)
- [Backend Architecture](docs/en/architecture/backend.md)
- [Frontend Architecture](docs/en/architecture/frontend.md)
- [API Endpoints](docs/en/api/endpoints.md)
- [WebSocket Events](docs/en/api/websocket.md)
- [Development Setup](docs/en/development/setup.md)
- [Workflows](docs/en/workflows/overview.md)

`docs-internal/` holds working drafts (project-analysis/improvement plans) that are not part of the published site — see `docs-internal/README.md`.

## License

Proprietary – All rights reserved.
