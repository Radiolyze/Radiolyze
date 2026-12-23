# Setup

## Voraussetzungen

- Docker mit Compose v2
- Fuer das Frontend ausserhalb von Docker: Node.js 22.12+ und npm
- Fuer das Backend ausserhalb von Docker: Python 3.11+

## Docker (empfohlen)

```bash
cp env.dev .env          # einmalig: Zugangsdaten sind Pflichtvariablen ohne Standardwert
docker compose up --build
```

### GPU Stack (vLLM + MedASR)

```bash
docker compose -f docker-compose.yml -f docker/compose/gpu.yml --profile gpu up --build
```

### Optional: Whisper ASR (OpenAI-kompatibel, mehrsprachig)

Statt MedASR (GPU) kann ein lokaler **faster-whisper**-Server (`hwdsl2/whisper-server`) genutzt werden. Dafür den Stack mit Overlay starten:

```bash
docker compose -f docker-compose.yml -f docker/compose/whisper.yml up --build
```

Der Dienst laeuft auf Port **9000** (Host). Beim ersten Start laedt das Image das gewaehlte Modell (Standard `base` ueber `WHISPER_MODEL`); das kann einige Minuten dauern.

Kombination mit GPU-Overlay (Reihenfolge: zuerst GPU, dann Whisper, damit die ASR-Umgebung aus `docker/compose/whisper.yml` gewinnt):

```bash
docker compose -f docker-compose.yml -f docker/compose/gpu.yml -f docker/compose/whisper.yml --profile gpu up --build
```

Das Overlay setzt die Backend-Variablen (`ASR_PROVIDER=whisper` und weitere, siehe [ASR-Provider](asr-providers.md)). `WHISPER_MODEL`, `WHISPER_LANGUAGE`, `WHISPER_DEVICE` und `WHISPER_COMPUTE_TYPE` lassen sich in `.env` setzen.

### GPU Stack (AMD ROCm)

```bash
DOCKER_BUILDKIT=1 docker build -f docker/Dockerfile.rocm -t vllm-rocm .
docker compose -f docker-compose.yml -f docker/compose/gpu.yml -f docker/compose/rocm.yml --profile rocm up --build
```

- ROCm Device Mounts: `/dev/kfd` und `/dev/dri`
- Optionale Build-Arg: `PYTORCH_ROCM_ARCH` (z. B. `gfx1100`, `gfx90a`, `gfx942`)

#### Source Build (ROCm)

```bash
git clone https://github.com/vllm-project/vllm.git
cd vllm
export PYTORCH_ROCM_ARCH=gfx1100
export VLLM_TARGET_DEVICE=rocm
pip install -r requirements/rocm.txt
pip install -e . --no-build-isolation
```

### Adressen

- Frontend: http://localhost:5173 (`admin` / `admin`)
- Backend: http://localhost:8000/api/v1/health
- Orthanc UI: http://localhost:8042
- DICOMweb: http://localhost:8042/dicom-web

Orthanc Login (lokal):

- User: `orthanc`
- Password: `orthanc`

Beim ersten Start werden automatisch Demo-Studien geladen (`ORTHANC_SEED_MODE`).

## Frontend Env (optional)

- `VITE_INFERENCE_MAX_FRAMES_CURRENT` (default: 16)
- `VITE_INFERENCE_MAX_FRAMES_PRIOR` (default: 8)
- `VITE_INFERENCE_MAX_FRAMES` (legacy fallback)
- `VITE_USE_MOCK_QUEUE=true` (Arbeitsliste mit eingebauten Demo-Faellen statt PACS)
- `VITE_ALLOW_MOCK_FALLBACK=true` (Demo-Daten, wenn ein Dienst nicht antwortet; nur fuer die Entwicklung)
- `VITE_DEBUG_CORNERSTONE=true` (Debug-Logs des Viewers)

## Install

```bash
npm install
```

## Dev Server

```bash
npm run dev
```

Er leitet `/api` und `/dicom-web` weiter. Ausserhalb von Docker die Ziele und die
Orthanc-Zugangsdaten in `.env` setzen: `VITE_API_PROXY_TARGET`, `VITE_DICOM_WEB_PROXY_TARGET`,
`DICOM_WEB_PROXY_USERNAME`, `DICOM_WEB_PROXY_PASSWORD` (siehe `env.example`).

## Backend

```bash
cd backend
pip install -r requirements.txt -r requirements-dev.txt
uvicorn app.main:app --reload
```

Ohne `DATABASE_URL` nutzt es die SQLite-Datei `app.db` und legt die Tabellen selbst an. KI-Jobs brauchen Redis (`REDIS_URL`) und einen Worker: `python -m app.worker`.

## Build

```bash
npm run build
```

## Code-Qualität

```bash
npm run typecheck      # TypeScript; der Build prueft keine Typen
npm run lint           # ESLint
npm run format          # Prettier — schreibt Änderungen
npm run format:check    # Prettier — nur prüfen (auch in CI genutzt)
```

Optional: [pre-commit](https://pre-commit.com/) installieren, um ruff/ruff-format (Backend, Segmenter) und eslint/prettier via lint-staged (Frontend) automatisch bei `git commit` auszuführen:

```bash
pip install pre-commit
pre-commit install
```
