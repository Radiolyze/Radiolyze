# ASR Provider Guide

How to configure, switch, and extend the speech recognition (ASR) provider in Radiolyze.

---

## Architecture Overview

The ASR pipeline lives entirely in `backend/app/asr_providers.py`. The backend exposes one function — `transcribe_audio()` — which selects the correct provider based on environment variables and posts audio to an OpenAI-compatible `/v1/audio/transcriptions` endpoint.

```
Frontend mic → POST /api/v1/reports/asr-transcript
  → transcribe_audio()
    ├── ASR switched off → mock (returns canned text)
    ├── ASR_PROVIDER=medasr → MedASR service (default)
    └── ASR_PROVIDER=whisper → Whisper-compatible service
```

Audio is processed **in-memory only**. No audio is written to disk or stored in the database, and neither is the transcript: it is returned to the app and enters the report when somebody saves it. The audit log records a SHA-256 hash of the audio and the length of the transcript.

---

## Environment Variables

These are variables of the `backend` service. `docker-compose.yml` sets the `MEDASR_*` ones to fixed values and does not pass on `ASR_*` from `.env`, so change them in an overlay such as `docker/compose/whisper.yml`. Only `MEDASR_FALLBACK_TO_MOCK` can be set in `.env`. The defaults below are those of the code; compose sets `MEDASR_ENABLED=true` and a timeout of 120 seconds.

| Variable | Default | Description |
|---|---|---|
| `ASR_ENABLED` | *(not set)* | Master switch — if set, it overrides `MEDASR_ENABLED` |
| `ASR_PROVIDER` | `medasr` | `whisper`, `whisper_http`, `openai` or `openai_audio` use the `ASR_OPENAI_*` variables; any other value means MedASR |
| `MEDASR_ENABLED` | `false` | Legacy switch (used if `ASR_ENABLED` not set) |
| `MEDASR_BASE_URL` | `http://medasr:8001` | MedASR service URL |
| `MEDASR_TRANSCRIBE_PATH` | `/v1/audio/transcriptions` | Transcription endpoint path |
| `MEDASR_MODEL` | `google/medasr` | Model name sent in the request |
| `MEDASR_REQUEST_TIMEOUT` | `60` | Request timeout in seconds |
| `MEDASR_API_KEY` | *(none)* | Optional Bearer token for the MedASR service |
| `MEDASR_FALLBACK_TO_MOCK` | `false` | Fall back to mock transcript on ASR failure |
| `ASR_OPENAI_BASE_URL` | *(uses MEDASR_BASE_URL)* | Override base URL for Whisper/OpenAI-compatible provider |
| `ASR_OPENAI_TRANSCRIBE_PATH` | *(uses MEDASR path)* | Override transcription path |
| `ASR_OPENAI_MODEL` | *(uses MEDASR_MODEL)* | Override model name for OpenAI-compatible provider |
| `ASR_OPENAI_API_KEY` | *(uses MEDASR_API_KEY)* | Override API key for OpenAI-compatible provider |
| `ASR_OPENAI_REQUEST_TIMEOUT` | `60` | Timeout for OpenAI-compatible provider |
| `ASR_SEND_LANGUAGE` | `true` | Whether to send the `language` field in the request |
| `MEDASR_DEFAULT_CONFIDENCE` | `0.0` | Confidence score when the provider does not return one |
| `ASR_MAX_FILE_SIZE` | `26214400` | Largest upload in bytes (25 MB); above that the answer is `413` |

---

## Provider: Mock (Default for Development)

With neither `ASR_ENABLED` nor `MEDASR_ENABLED` set, as when the backend runs outside Docker, `transcribe_audio()` returns a canned transcript from `backend/app/mock_logic.py`. This is suitable for frontend development and unit tests — no ASR service required.

With `docker compose up` alone, MedASR is switched on but not running: a dictation ends with an error. Add the GPU or the Whisper overlay.

---

## Provider: MedASR (Medical-Optimised GPU ASR)

MedASR is a medical-vocabulary-optimised speech recognition service with an OpenAI-compatible API. It requires a GPU.

```bash
docker compose -f docker-compose.yml -f docker/compose/gpu.yml --profile gpu up --build
```

The `medasr` service is defined in `docker-compose.yml` with the profile `gpu`. It listens on port 8001 inside the Docker network and on `127.0.0.1:8003` on the host.

**Verify MedASR is running:**

```bash
curl http://localhost:8003/v1/models
docker compose logs medasr --tail=20
```

---

## Provider: Whisper (CPU or GPU, Multilingual)

[Faster-Whisper](https://github.com/guillaumekln/faster-whisper) is an open-source multilingual ASR model. It supports CPU inference, making it usable without a GPU. It provides an OpenAI-compatible API.

The overlay contains all settings of the backend:

```bash
docker compose \
  -f docker-compose.yml \
  -f docker/compose/whisper.yml \
  up --build
```

**Model selection (Whisper):**

```bash
# .env — choose model size
WHISPER_MODEL=base        # 74M params — fast, good for EN
WHISPER_MODEL=small       # 244M — better accuracy
WHISPER_MODEL=medium      # 769M — multilingual quality
WHISPER_MODEL=large-v3    # 1.5B — best accuracy, requires more RAM
```

The first startup downloads the selected model; this can take several minutes.

**Verify Whisper is running:**

```bash
curl -f http://localhost:9000/docs > /dev/null && echo ok
docker compose logs whisper-asr --tail=20
```

---

## Combining GPU Inference + Whisper

To run both vLLM (MedGemma) and Whisper-ASR simultaneously:

```bash
docker compose \
  -f docker-compose.yml \
  -f docker/compose/gpu.yml \
  -f docker/compose/whisper.yml \
  --profile gpu \
  up --build
```

In this configuration, vLLM uses the GPU and Whisper the CPU (`WHISPER_DEVICE`). MedASR starts as well but is not used.

---

## Adding a Custom ASR Provider

Any service that implements the OpenAI `/v1/audio/transcriptions` endpoint can be used. The request format is:

```http
POST /v1/audio/transcriptions
Content-Type: multipart/form-data

file=<audio_blob>
model=<model_name>
language=<iso_639_1_code>  (optional)
```

Expected response:

```json
{
  "text": "The transcribed text here."
}
```

To integrate a custom provider:

1. Stand up a service implementing the above API
2. Write an overlay with the settings of the backend:

```yaml
# docker/compose/my-asr.yml
services:
  backend:
    environment:
      ASR_ENABLED: "true"
      ASR_PROVIDER: openai_audio
      ASR_OPENAI_BASE_URL: http://your-service:PORT
      ASR_OPENAI_MODEL: your-model-name
      ASR_OPENAI_API_KEY: ${ASR_OPENAI_API_KEY:-}  # if required
```

3. Start with it: `docker compose -f docker-compose.yml -f docker/compose/my-asr.yml up -d`
4. Test with the mic in the report workspace

Dictations are patient data. Only use a service that is allowed to receive them.

No code changes are required for standard OpenAI-compatible providers.

---

## Language Support

The frontend sends the dictation language from the user's settings (`de-DE` or `en-US`) with each audio upload. The `normalize_asr_language()` function converts this to ISO 639-1 (`de`) before sending it to the ASR service.

```python
# backend/app/asr_providers.py
def normalize_asr_language(language: str | None) -> str | None:
    """Map BCP-47 tags (e.g. de-DE) to ISO-639-1 for OpenAI-style ASR APIs."""
```

To disable language hinting (some providers ignore it or error on it):

```yaml
ASR_SEND_LANGUAGE: "false"
```

---

## Fallback Behaviour

If ASR fails (network error, service unavailable, timeout), the backend:

1. Logs a warning with the error details
2. Answers with `502`; the frontend shows an error and the findings can still be typed

For demos without an ASR service, a canned transcript can be returned instead. It is an invented finding, so never set this where real reports are dictated:

```bash
MEDASR_FALLBACK_TO_MOCK=true
```

---

## Testing ASR Integration

```bash
# 0. Log in
curl -c cookies.txt -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"<password>"}' http://localhost:8000/api/v1/auth/login

# 1. Check that the backend reaches the ASR service
curl -s -b cookies.txt http://localhost:8000/api/v1/health/detailed | python3 -m json.tool

# 2. Run the ASR provider unit tests
cd backend
python -m pytest tests/test_asr_providers.py -v

# 3. Manual audio test (requires a WAV/MP3 file)
curl -b cookies.txt -X POST http://localhost:8000/api/v1/reports/asr-transcript \
  -F "file=@sample.wav" \
  -F "language=de"
```

---

## Audit Trail

Every successful transcription for a report (real or mock) creates an audit event:

```json
{
  "event_type": "asr_transcription",
  "actor_id": "user-abc",
  "report_id": "r-123",
  "metadata": {
    "provider": "openai_audio",
    "model_version": "whisper-1",
    "input_hash": "a3f8b2c1d4e5f6a7...",
    "transcript_length": 182,
    "asr_language_requested": "de-DE",
    "confidence": 0.0,
    "latency_ms": 1240
  }
}
```

Audio and transcript are not part of it.

---

## Related

- [GPU Setup](../admin/gpu-setup.md) — NVIDIA/AMD prerequisites for MedASR
- [Model Switching](../research/model-switching.md) — switching the inference backend
- [Development Setup](setup.md) — local dev environment
- [Testing](testing.md) — running ASR tests
