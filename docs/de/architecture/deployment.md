# Deployment

## Lokal (Docker Compose)

`docker-compose.yml` liefert:

- Frontend (Vite Entwicklungsserver)
- Backend (FastAPI Orchestrator); `migrate` aktualisiert vorher das Datenbankschema
- `worker` (KI-Jobs) und `worker-segmentation`
- Segmenter (3D-Modelle, Schichten fuer die KI)
- Redis (Queue + WS Events)
- Orthanc (DICOM + DICOMweb, Basic Auth)
- Orthanc Seeder (Sample-DICOM Import)
- PostgreSQL
- Jaeger (Traces)

GPU Services gibt es mit dem Overlay `docker/compose/gpu.yml` und dem Profil `gpu`:

- vLLM MedGemma (Multimodal)
- MedASR (Speech)
- AMD ROCm Overlay via `docker/compose/rocm.yml` (Image: `vllm-rocm`)

Ohne GPU funktioniert das Diktat mit `docker/compose/whisper.yml`.

Produktion: `docker/compose/prod.yml` (fertig gebaute Web-App hinter nginx mit HTTPS, Neustarts, keine Demo-Studien), siehe [Deployment-Leitfaden](../admin/deployment.md#produktion).

### Orthanc Hinweise

- Login mit `env.dev` (lokal): `orthanc / orthanc`
- DICOMweb Root: `/dicom-web`
- Seeder via `ORTHANC_SEED_ENABLED` und `ORTHANC_SEED_MODE` steuerbar; nicht Teil des Produktions-Setups.

## Zielumgebungen

- On-Prem (Krankenhausnetz)
- Private Cloud / VPC
- Hybrid (Viewer lokal, Inference intern)

## vLLM GPU-Dienst (Multimodal)

vLLM laeuft als separater GPU-Dienst (OpenAI-kompatible API, Multimodal Support).

### Hardware Richtwerte

- Minimum: 1x RTX 4090 (24GB) -> 4B MedGemma + 4 parallel
- Optimal: 1x A100 40GB -> 8-12 parallel
- Batch: 4x A100 -> 50+ parallel

### Startbefehl (MedGemma)

Wie in `docker-compose.yml`:

```bash
vllm serve google/medgemma-1.5-4b-it \
  --dtype bfloat16 \
  --max-model-len 32768 \
  --max-num-seqs 4 \
  --gpu-memory-utilization 0.90 \
  --trust-remote-code \
  --served-model-name medgemma-radiology
```

MedASR laeuft als separater Dienst.

## Wichtige Konfigurationen

- Secrets, Ports, HTTPS: [Deployment-Leitfaden](../admin/deployment.md)
- Internetnutzung/Model-Updates: [Internetnutzung Strategie](../operations/internet-usage.md)
