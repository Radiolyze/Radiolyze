# Data Flow

## Reporting Workflow

1. **Queue Selection**: The radiologist selects a study.
2. **DICOM Load**: The viewer loads the DICOMweb stack from Orthanc through the `/dicom-web` proxy.
3. **ASR Dictation**: Audio -> ASR -> findings text.
4. **AI Suggestion**: On request, MedGemma suggests an impression or, from the images alone, findings. It becomes part of the report when the radiologist saves it.
5. **QA Checks**: Completeness, own rules, reminder of guidelines.
6. **Critical Findings**: The saved text is searched for them; somebody has to acknowledge each one.
7. **Sign-off**: The radiologist signs the saved text they have open. After that only addenda are possible.
8. **Export**: JSON or DICOM SR, PDF through the API. The DICOM export of a signed report is also stored in Orthanc.
9. **Audit**: The steps are written to the audit log.

## Data Formats

- DICOM (image data)
- JSON (report, QA, audit)
- DICOM SR (Basic Text SR, or JSON)
- Image URLs / local image paths for multimodal inference (rendered frames; slices of a volume as PNG)
- Image refs (study/series/frame metadata, role=current|prior)
- Evidence indices (back-references to the image manifest)

## Error Handling

- Inference down -> the job fails visibly, the report can still be written by hand
- DICOM load failure -> retry or alternative source
