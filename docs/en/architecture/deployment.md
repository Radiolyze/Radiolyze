# Deployment

## Local (Docker Compose)

`docker-compose.yml` provides:

- Frontend (Vite development server)
- Backend (FastAPI orchestrator); `migrate` updates the database schema first
- `worker` (AI jobs) and `worker-segmentation`
- Segmenter (3D models, slices for the AI)
- Redis (queue + WS events)
- Orthanc (DICOM + DICOMweb, basic auth)
- Orthanc seeder (sample DICOM import)
- PostgreSQL
- Jaeger (traces)

GPU services are available with the overlay `docker/compose/gpu.yml` and the profile `gpu`:

- vLLM MedGemma (multimodal)
- MedASR (speech)
- AMD ROCm overlay via `docker/compose/rocm.yml` (image: `vllm-rocm`)

Without a GPU, dictation works with `docker/compose/whisper.yml`.

Production: `docker/compose/prod.yml` (built web app behind nginx with HTTPS, restarts, no demo studies), see the [Deployment Guide](../admin/deployment.md#production).

### Orthanc Notes

- Login with `env.dev` (local): `orthanc / orthanc`
- DICOMweb root: `/dicom-web`
- Seeder controlled via `ORTHANC_SEED_ENABLED` and `ORTHANC_SEED_MODE`; not part of the production setup.

## Target Environments

- On-premises (hospital network)
- Private cloud / VPC
- Hybrid (viewer local, inference internal)

## vLLM GPU Service (Multimodal)

vLLM runs as a separate GPU service (OpenAI-compatible API, multimodal support).

### Hardware Guidelines

- Minimum: 1x RTX 4090 (24 GB) -> 4B MedGemma + 4 parallel
- Optimal: 1x A100 40 GB -> 8–12 parallel
- Batch: 4x A100 -> 50+ parallel

### Start Command (MedGemma)

As in `docker-compose.yml`:

```bash
vllm serve google/medgemma-1.5-4b-it \
  --dtype bfloat16 \
  --max-model-len 32768 \
  --max-num-seqs 4 \
  --gpu-memory-utilization 0.90 \
  --trust-remote-code \
  --served-model-name medgemma-radiology
```

MedASR runs as a separate service.

## Key Configurations

- Secrets, ports, HTTPS: [Deployment Guide](../admin/deployment.md)
- Internet usage/model updates: [Internet Usage Strategy](../operations/internet-usage.md)
