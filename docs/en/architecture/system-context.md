# System Context

## Actors

- Radiologist (report authoring and sign-off)
- PACS / DICOM source (image data)
- Orthanc (DICOM routing + DICOMweb)
- FastAPI orchestrator (workflow and audit)
- ASR/inference worker (MedASR, MedGemma)
- Compliance repository (audit logs, EU AI Act)

## Context Diagram (Textual)

1. The radiologist uses the UI for DICOM viewing and report authoring.
2. The UI loads studies via DICOMweb (Orthanc), through a proxy that only lets logged-in users read.
3. Dictation is forwarded to the ASR service.
4. On request, the inference pipeline suggests findings and impression.
5. QA checks verify completeness, critical findings have to be acknowledged.
6. After sign-off, the DICOM SR export also stores the report in Orthanc. The steps are in the audit log.

## Non-Goals

- No automatic sign-off without human oversight.
- No storage of PHI in client-side logs.
