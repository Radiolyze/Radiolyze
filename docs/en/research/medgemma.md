# MedGemma — Model Deep Dive

How Radiolyze uses the MedGemma model: configuration, structured output and audit trail. Benchmarks, training data and bias are in the [MedGemma Model Card](../compliance/model-card-medgemma.md).

---

## Model Overview

| Field | Value |
|---|---|
| Model family | MedGemma (Google) |
| Variant | `google/medgemma-1.5-4b-it`, set in `docker-compose.yml` |
| Name towards the backend | `medgemma-radiology` (`--served-model-name`) |
| Modality | Multimodal: text + medical images (JPEG/PNG) |
| Serving framework | vLLM (OpenAI-compatible chat completions) |
| Role in Radiolyze | Suggestions for findings and impression, boxes on chest radiographs, analysis of volumes and comparisons (API) |

MedGemma is a **general-purpose medical multimodal model**, not a radiology-specific one. Radiolyze does **not** fine-tune it.

---

## From the Image to the Suggestion

1. Orthanc renders frames via WADO-RS. For volumes, the segmenter renders the slices as 896×896 PNG.
2. The backend puts them as `image_url` content into the chat completion request, together with prompt and findings text.
3. The model answers with JSON: text and the indices of the images it refers to.
4. The app shows the text as a suggestion and the images as evidence.

Up to 16 frames from the current study and 8 from a prior one are sent per call (`VITE_INFERENCE_MAX_FRAMES_CURRENT`, `VITE_INFERENCE_MAX_FRAMES_PRIOR`). A switch in the impression panel sends all frames instead; a long series then exceeds the context of the model and the job fails. Details: [Inference Architecture](../architecture/medgemma-usage.md).

---

## Known Limitations

| Limitation | Description | Mitigation in Radiolyze |
|---|---|---|
| Hallucinations | Like all LLMs, MedGemma can describe findings that are not in the image | AI text is a suggestion until a person saves it, and a person has to sign |
| Language | The prompts are in English and ask for the language of the findings text. Nothing is translated | Radiologist reviews the text |
| Population and modality bias | See the model card | Local validation, see the [Validation Guide](validation.md) |
| Image quality | Poor images reduce accuracy; the app does not check image quality | Radiologist reviews the images |
| Selection of images | Usually only some frames of a series are sent. A finding between them is not seen | Evidence images show what the answer refers to |
| No clinical context | The model knows neither history nor lab results, only the findings text | Radiologist integrates the context |
| No confidence | vLLM returns none. The number shown is a fixed default (0) | — |

---

## Inference Configuration

| Parameter | Where | Value | Notes |
|---|---|---|---|
| Model | `command` of `vllm-medgemma` in `docker-compose.yml` | `google/medgemma-1.5-4b-it` | See [Model Switching](model-switching.md) |
| vLLM endpoint | `VLLM_BASE_URL` in `docker-compose.yml` | `http://vllm-medgemma:8000/v1` | On the host: `http://localhost:8002/v1` |
| Temperature | `VLLM_TEMPERATURE` in `.env` | `0.1` | Low temperature = more deterministic |
| Max tokens | `VLLM_MAX_TOKENS` in `.env` | `4096` | Limit for the answer |
| JSON output | `VLLM_GUIDED_JSON` in `.env` | `true` | |
| Strict schema | `VLLM_SCHEMA_STRICT` in `.env` | `false` | `true`: an answer that does not match the schema fails the job |
| Context | `--max-model-len` in `docker-compose.yml` | `32768` | |
| Frames | `VITE_INFERENCE_MAX_FRAMES_CURRENT` / `_PRIOR` in `.env` | `16` / `8` | With `prod.yml` built in: rebuild the frontend |

**Context budget:**

```
Each 896x896 image ≈ 256 tokens
16 + 8 frames ≈ 6,144 image tokens
64 slices of a volume ≈ 16,384 image tokens (at most 85 ≈ 21,760)
+ prompt + up to 4,096 tokens for the answer
```

---

## Structured Output

The prompts ask for a JSON object, and the request carries the schema (`response_format`). The answer of the prompt `summary`, which both AI buttons use:

```json
{
  "summary": "No acute cardiopulmonary findings. Heart size normal.",
  "evidence_indices": [2, 5, 7],
  "limitations": "Lateral view missing."
}
```

- `summary`: the suggested text
- `evidence_indices`: the images the answer refers to, counted from 1 in the order they were sent
- `limitations`, `confidence` (`low`, `medium`, `high`): optional

`GET /api/v1/inference/schemas` returns all schemas with their version.

---

## Audit Trail Integration

Every job leaves `inference_queued`, `inference_started` and `inference_completed` or `inference_failed` in the audit log, and a row in `inference_jobs`:

```json
{
  "event_type": "inference_completed",
  "actor_id": "u-001",
  "study_id": "1.2.840...",
  "report_id": "report-1.2.840...",
  "metadata": {
    "job_id": "…",
    "model_version": "medgemma-radiology",
    "input_hash": "a3f8b2c1d4e5f6a7…",
    "output_summary": "No acute cardiopulmonary findings. …",
    "schema_name": "summary_output",
    "schema_version": "1.3",
    "prompt": { "task": { "prompt_type": "summary", "version": 1, "fingerprint": "…" } },
    "image_refs": [{ "study_id": "…", "series_id": "…", "instance_id": "…", "frame_index": 12 }],
    "latency_ms": 2140,
    "source": "worker"
  }
}
```

`input_hash` is a SHA-256 hash of study UID, findings text and image references. The event contains the beginning of the AI text, so treat it as patient data.

---

## Version Management

1. `model_version` is the name the backend asks for, not the weights. If you change the model, change the name as well, see [Model Switching](model-switching.md); otherwise old and new results cannot be told apart.
2. `docker-compose.yml` does not pin a revision of the model. For a fixed state add `--revision <commit>` to the command.
3. After any model change: validate again (see [Validation Guide](validation.md)) and watch the [drift report](../operations/observability.md#drift-monitoring).

---

## Related

- [Model Switching Guide](model-switching.md) — step-by-step backend replacement
- [Validation Guide](validation.md) — benchmarking and performance measurement
- [Inference Architecture](../architecture/medgemma-usage.md) — implementation details
- [GPU Setup](../admin/gpu-setup.md) — hardware requirements and configuration
- [Audit Logging](../compliance/audit-logging.md) — audit trail schema
- [Risk Management](../compliance/risk-management.md) — AI risk analysis
