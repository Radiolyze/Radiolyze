# Architektur Uebersicht

## Ziele

- Radiologist-First Design: wenige Klicks, aber KI und Freigabe nur, wenn der Radiologe sie startet
- Dark Mode Default und hohe Kontraste (WCAG 2.1 AA)
- Echtzeit-Feedback fuer ASR, AI-Inferenz, QA
- Audit-Trails und Human Oversight, wie sie der EU AI Act verlangt

## Systemuebersicht

Die Architektur nutzt einen offenen, privacy-erhaltenden Stack:

- **Frontend**: React + TypeScript, Cornerstone-basierter Viewer
- **DICOM**: Orthanc als Mini-PACS und DICOMweb Provider
- **Orchestrator**: FastAPI fuer Workflow, Versionierung, Audit Logging
- **ASR**: MedASR (GPU) oder Whisper (CPU)
- **Inference**: MedGemma (multimodal) auf vLLM
- **Segmenter**: 3D-Modelle aus CT-Serien, Schichten von CT/MR-Serien fuer die KI
- **Guidelines**: Textsuche oder mit einem Embedding-Dienst (`EMBEDDING_BASE_URL`) Suche nach Bedeutung; nicht Teil der Prompts
- **Queue/Worker**: RQ + Redis fuer Inference- und Segmentierungs-Jobs und Status-Events

## Architekturprinzipien

1. **Entkopplung**: Viewer und Report-Editing sind separat gekapselt.
2. **Observability**: Jeder Schritt erzeugt Audit-Events.
3. **Fallback**: UI bleibt funktionsfaehig bei Inferenz-Fehlern.
4. **Compliance**: Logging und Human Oversight sind First-Class.

## Kernmodule im Repo

- `src/components/Layout`: Shell, Header
- `src/components/Viewer`: DICOM Viewer UI + Progress Overlay
- `src/components/RightPanel`: Findings, Impression, QA, Templates, Guidelines
- `src/services`: API, Orthanc, WebSocket, Audit Logger
- `src/hooks`: Report-Zustand, ASR, Viewer, Shortcuts
- `backend/app/api`, `backend/app/services`: Routen und die Logik dahinter
- `services/segmenter`: Segmentierungsdienst
