# Model Card – MedGemma (via vLLM)

**Created:** 2026-04-25, checked against Google's model card and the code: 2026-12-23  
**Reference:** EU AI Act Annex IV § 6 / § 11

---

## 1. Model identification

| Field | Value |
|------|------|
| Model family | MedGemma (Google) |
| Default model | `google/medgemma-1.5-4b-it`, set in the command of `vllm-medgemma` in `docker-compose.yml`, served under the name `medgemma-radiology` |
| Modality | Multimodal: text + image (radiology JPEG/PNG) |
| Serving framework | vLLM (OpenAI-compatible chat completions endpoint) |
| Use mode | Text suggestions for reports, localization on chest X-rays |

---

## 2. Intended use

### 2.1 In-scope use

For research and teaching only, see the [Disclaimer](../legal/disclaimer.md):

- Suggest report text from findings + DICOM-derived images.
- Localize suspicious regions (bounding boxes) on single chest X-rays (CR/DX; other modalities are refused).
- Assist with reporting — **not** a replacement for clinician judgement.

### 2.2 Out-of-scope use

- Autonomous clinical decisions without human approval.
- Use outside radiology imaging (histology, endoscopy, etc.).
- Primary diagnosis in emergencies without parallel clinical assessment.
- Paediatric or pregnancy-related reporting without dedicated validation.

Google states that the outputs are not intended to directly inform clinical diagnosis or patient management, and that the model has to be validated for the specific use.

---

## 3. Training data (upstream)

MedGemma is an upstream model released by Google. Radiolyze performs
**no pretraining**. The notes below summarize Google's model card for
MedGemma 1.5.

| Category | Details |
|-----------|---------|
| Architecture | Gemma 3 (Transformer decoder) + SigLIP vision encoder |
| Base pretraining | Large corpus of text and code (Gemma 3) |
| Medical training | De-identified medical data: chest X-rays with reports (MIMIC-CXR), CT and MR, histopathology, ophthalmology and dermatology images, medical texts and questions; public and proprietary datasets |
| License | Health AI Developer Foundations Terms |
| Source | `https://huggingface.co/google/medgemma-1.5-4b-it` |

> For regulatory assessment, obtain the current MedGemma technical report from
> the manufacturer and record it as part of your Annex IV documentation.

---

## 4. Evaluation metrics (upstream)

Google's own figures for MedGemma 1.5 4B, in percent:

| Benchmark | Task | Metric | MedGemma 1.5 4B |
|-----------|------|--------|-----------------|
| CheXpert | Chest X-ray classification | Macro F1 (5 conditions) | 48.2 |
| MIMIC-CXR | Chest X-ray classification | Macro F1 (5 conditions) | 89.5 |
| MIMIC-CXR | Radiology report generation | RadGraph F1 | 27.2 |
| CT-RATE | CT classification (18 conditions) | Macro F1 | 27.0 |
| VQA-RAD | Radiology VQA | Accuracy (closed questions) | 70.2 |
| MedQA | Medical QA | Accuracy | 69.1 |

> The benchmarks say nothing about the quality of the reports in Radiolyze,
> which has not been measured. Local validation for the intended use and
> population is required (EU AI Act Art. 9).

---

## 5. Known limitations and biases

| Limitation | Description | Mitigation in Radiolyze |
|-----------|-------------|--------------------------|
| Language bias | Google evaluated mainly in English; German reports may lose nuance or come back in English | None. The prompt asks for the language of the findings "when possible" |
| Population bias | Many of the training datasets come from US institutions | None; local validation required |
| Several images | Google evaluated mainly single images, not the understanding of several ones | None. Radiolyze sends up to 16 current and 8 prior images |
| Modality bias | Trained on chest X-ray, CT and MR among others; other modalities are not covered by the benchmarks | Localization is limited to chest X-rays; text suggestions are not |
| Hallucinations | Can generate findings not present in the image | Text is a suggestion; a person has to sign. The QA checks do not compare text and image |
| Image quality | Artefacts/noise reduces accuracy | None; there is no check of the image quality |
| Confidence | The model returns no numeric confidence. The app shows the configured default (`VLLM_DEFAULT_CONFIDENCE`, 0 %) | Ignore the figure |

---

## 6. Inference configuration in Radiolyze

| Parameter | ENV var | Default |
|-----------|---------|---------|
| Model name in requests | `INFERENCE_MODEL_VERSION`, else `VLLM_MODEL_NAME` | `medgemma-radiology` |
| Endpoint | `VLLM_BASE_URL` | `http://vllm-medgemma:8000/v1` |
| Temperature | `VLLM_TEMPERATURE` | 0.1 |
| Max tokens | `VLLM_MAX_TOKENS` | 4096 |
| Guided JSON | `VLLM_GUIDED_JSON` | `true`, for structured outputs |

The first two are fixed in `docker-compose.yml`; change them there or in an overlay.

---

## 7. Audit trail

Each inference call creates an `InferenceJob` entry that includes:

- `model_version` (the configured name such as `medgemma-radiology`, or `mock-…` for demo text; not the revision of the model)
- `input_hash` (SHA-256 over study ID, findings text and image references)
- `queued_at`, `started_at`, `completed_at`
- `summary_text`, the text the model returned
- `metadata` containing `image_refs` (Instance UIDs, frame indices) and the version of the prompts

---

## 8. Versioning and update process

1. Change the model in the command of `vllm-medgemma` and restart the container.
2. Change `--served-model-name` and the names in the table above at the same time. Otherwise the results of both models carry the same name in the audit log.
3. After updates, watch the drift page closely. It shows failures and QA results, not the medical quality.
4. Validate every new model before using it.

---

## 9. Contact and responsibility

- **Model manufacturer:** Google (`google/medgemma-1.5-4b-it`)
- **System operator / provider:** (TBD — Annex IV § 1)
- **Technical contact:** (TBD)

