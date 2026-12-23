# MedGemma 1.5 Usage in the Project (Current State)

## Objective and Scope
- Focus: Using MedGemma 1.5 capabilities within the existing product.
- No fine-tuning: this covers only current runtime usage and data collection for future evaluation.

## Methods and Sources in the Repo
- Runtime inference: `backend/app/inference_clients/`, `backend/app/api/inference.py` (routes) with `backend/app/services/inference_queue/` (queueing, job payloads, status), `backend/app/tasks.py`
- Image sources and selection: `src/hooks/useDicomSeriesInstances.ts`, `src/hooks/reporting/inferenceHelpers.ts`, `src/hooks/useReport.ts`
- Deployment: `docker-compose.yml`
- Viewer and comparison: [Viewer Components](../components/viewer.md), `src/components/Viewer/*`, `src/hooks/usePriorStudies.ts`
- Annotations/data collection: `backend/app/api/annotations.py`, `backend/app/api/training.py` (routes) with `backend/app/services/training_export/` (dataset formats, ZIP, frame fetch), `src/types/annotations.ts`
- Audit/compliance: [Audit Logging](../compliance/audit-logging.md), `backend/app/audit.py`

## Summary
The app uses MedGemma 1.5 for multimodal image-text inference (impression, reading
of the images) on rendered frames of the current and a prior series, and for boxes
around findings on chest radiographs. The backend can also analyse a CT/MR volume
and compare two series, both rendered on the server; **these two are only available
through the API, the app has no buttons for them yet**. The volume is passed on as a
sequence of slices, not as real 3D data. WSI/pathology and EHR documents are not
integrated.

## Capability Mapping: MedGemma 1.5 vs. Implementation

| Capability | Status | Implementation | Notes |
| --- | --- | --- | --- |
| Multimodal (text + images) | in use | vLLM chat completion with `image_url` content; prompts for summary/impression | `backend/app/inference_clients/` |
| Multi-frame/series input | in use | The frontend selects frames evenly from the series | `src/hooks/reporting/inferenceHelpers.ts` |
| Longitudinal (current + prior) | in use / API only | Prior frames with role and time delta in the impression; structured comparison via `/api/v1/inference/comparison` | `backend/app/inference_clients/comparison.py:generate_comparison_text` |
| 3D volume analysis | API only | Segmenter `/preprocess/medgemma` renders DICOM CT/MR to ≤85 windowed 896×896 slices | `services/segmenter/app/medgemma_preprocess.py`, `backend/app/inference_clients/volume.py:generate_volume_inference_summary` |
| Anatomical localization/detection | in use (CXR) | Endpoint for CR/DX with `cxr_finding` and `cxr_anatomy` modes (the app uses the first); each box carries a `category` (`pathological`/`anatomical`/`other`) the viewer colours by | `backend/app/inference_clients/localize.py:generate_localize_findings`, `backend/app/services/inference_queue/localize.py` |
| Evidence/provenance | in use | Evidence indices extracted from model response and referenced in UI | `backend/app/inference_clients/`, `src/components/RightPanel/ImpressionPanel.tsx` |
| WSI/pathology | not used | No WSI pipeline, no tile processing | - |
| Clinical documents/EHR | not used | No EHR imports; only report text in the system | - |
| Speech (MedASR) | in use | ASR service via vLLM; UI captures dictation | `backend/app/asr_providers.py`, `src/hooks/useASR.ts` |

## Additional Detail: 3D Data and MedGemma Input Format

### Chat/Multimodal Format
- vLLM uses an OpenAI-compatible chat format with multimodal `content`.
- The project sends `image_url` entries (WADO-RS URLs or base64 data URLs).
- No direct DICOM/NIfTI handoff; everything goes through rendered 2D images.
- References: `backend/app/image_encoder.py` (`_build_multimodal_content`, `_encode_image_path`).

### Two Pipelines
1. **2D frames** (`/api/v1/inference/queue`): WADO-RS frames selected by the
   frontend (16 current / 8 prior by default). vLLM fetches them from Orthanc.
   The prompt lists for each image role, study date, series, modality, frame,
   slice thickness and pixel spacing.
2. **Volumes** (`/api/v1/inference/volume`, `/comparison`): the segmenter loads the
   DICOM series, applies windowing by modality, resizes to 896×896 and returns the
   slices (64 by default, at most 85) as inline `data:image/png;base64` images. The
   prompt names their order.

- vLLM is served with `--max-model-len 32768` (85 slices are about 21,760 vision
  tokens, plus prompt and output) and `VLLM_MAX_TOKENS=4096`.
- `VLLM_GUIDED_JSON=true` asks vLLM for JSON and sends the schema along. The backend
  checks the answer against it. An answer that does not match is still used, unless
  `VLLM_SCHEMA_STRICT=true` fails the job.
- References: `docker-compose.yml`, `backend/app/vllm_client.py`, `backend/app/schema_validator.py`.

### Window Presets (Volume Preprocessor)
| Modality | Default Preset | Centre / Width | Notes |
| --- | --- | --- | --- |
| CT (auto) | `mediastinum` | 40 / 400 HU | Words in the series description select another one: `lung`, `thorax`, `chest`; `bone`; `abd`, `liver`, `pelvis` |
| CT (lung) | `lung` | -600 / 1500 HU | |
| CT (bone) | `bone` | 300 / 1500 HU | |
| CT (abdomen) | `abdomen` | 40 / 400 HU | |
| MR | `mr` | 1./99. percentile | Robust per-slice rescale, no fixed centre/width |

## Data Collection (Without Fine-Tuning)

### What Is Captured
- DICOM frame references: study/series/instance/frame, WADO URL, study date, modality, role, time delta, pixel spacing, slice thickness, orientation and position.
- Reports: findings/impression, QA status, QA warnings; which prior study was open next to it (`report_comparisons`).
- Inference metadata: model name, input hash, first 240 characters of the output, evidence indices, prompt version and fingerprint, schema version; for volumes window, strategy and number of slices.
- Annotations: 2D geometry (bounding box/handles), labels, category, severity, laterality, region.
- Audit events: event type, actor, timestamp, metadata, source.

### Where Data Is Stored/Exported
- DB tables: `reports`, `inference_jobs`, `annotations`, `audit_events`.
- Export of the annotations: COCO, HuggingFace or Radiolyze format, optionally with images.

## Open Points
1. No user interface for volume analysis and AI comparison.
2. For volumes, the instance UIDs of the slices sent are not stored, only their number and the settings.
3. Evidence is not linked to annotations.
4. Findings and impression are free text; no normalized ontologies (RadLex, SNOMED).
5. Guidelines and templates do not reach the prompts.
6. No replay of a job with the same images and no golden sets for evaluation.
7. WSI, dermatology and ophthalmology are not supported.
