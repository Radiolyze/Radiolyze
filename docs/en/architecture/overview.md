# Architecture Overview

## Goals

- Radiologist-First Design: few clicks, but AI and sign-off only when the radiologist starts them
- Dark Mode by default with high contrast (WCAG 2.1 AA)
- Real-time feedback for ASR, AI inference, and QA
- Audit trails and human oversight as the EU AI Act asks for

## System Overview

The architecture uses an open, privacy-preserving stack:

- **Frontend**: React + TypeScript, Cornerstone-based viewer
- **DICOM**: Orthanc as mini-PACS and DICOMweb provider
- **Orchestrator**: FastAPI for workflow, versioning, and audit logging
- **ASR**: MedASR (GPU) or Whisper (CPU)
- **Inference**: MedGemma (multimodal) on vLLM
- **Segmenter**: 3D models from CT series, slices of CT/MR series for the AI
- **Guidelines**: Text search, or by meaning with an embedding service (`EMBEDDING_BASE_URL`); not part of the prompts
- **Queue/Worker**: RQ + Redis for inference and segmentation jobs and status events

## Architecture Principles

1. **Decoupling**: Viewer and report editing are separately encapsulated.
2. **Observability**: Every step produces audit events.
3. **Fallback**: The UI remains functional when inference fails.
4. **Compliance**: Logging and human oversight are first-class concerns.

## Core Modules in the Repo

- `src/components/Layout`: Shell, header
- `src/components/Viewer`: DICOM viewer UI + progress overlay
- `src/components/RightPanel`: Findings, impression, QA, templates, guidelines
- `src/services`: API, Orthanc, WebSocket, audit logger
- `src/hooks`: Report state, ASR, viewer, keyboard shortcuts
- `backend/app/api`, `backend/app/services`: Routes and the logic behind them
- `services/segmenter`: Segmentation service
