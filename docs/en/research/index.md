# Guide for Researchers & AI Specialists

This section covers the AI subsystem of Radiolyze: the MedGemma model, the inference pipeline,
how to replace or extend the AI backend, and how to validate outputs.

---

## AI System Overview

Radiolyze uses a **multimodal AI pipeline** to generate radiological report drafts from DICOM images:

```
Rendered frames or slices
        │
        ▼
  Inference Client          backend/app/inference_clients/
  (OpenAI-compatible)
        │
        ▼
    vLLM Server             GPU Docker container
  + MedGemma Model          google/medgemma-1.5-4b-it
        │
        ▼
  Suggested text            JSON answer with references to the images
```

**Key properties:**
- The inference endpoint is **OpenAI API-compatible** (`/v1/chat/completions`)
- Images are sent as links to frames rendered by Orthanc, or embedded as base64
- Number of frames is configurable: `VITE_INFERENCE_MAX_FRAMES_CURRENT` (default: 16)
- Admins can change the prompts on the settings page

---

## MedGemma Model

### What it is

[MedGemma](https://huggingface.co/google/medgemma) is a multimodal language model by Google,
fine-tuned on medical imaging data. It receives images and text instructions and produces
structured medical text.

### Capabilities

- Describing findings from chest X-rays, CT, and MR images
- Drafting an impression from findings text and images
- Following the output format defined in the prompt

### Limitations and Known Issues

!!! warning "Clinical validation required"
    MedGemma is a research model. Its outputs have **not been clinically validated** for the
    specific patient population, image quality, and use cases of your institution. Do not use
    AI outputs without radiologist review.

| Limitation | Details |
|---|---|
| Hallucinations | The model can generate plausible-sounding but incorrect findings |
| Image quality sensitivity | Low-quality or non-standard imaging reduces accuracy |
| Modality coverage | Best performance on chest X-ray; CT/MR performance varies by sequence |
| Language | The prompts are in English and ask for the language of the findings text; without findings text nothing sets the language |
| Rare findings | Uncommon pathologies may be missed or mischaracterised |
| No patient history | Model has no access to clinical context beyond the images and prompt |

### Bias Considerations

- Training data demographics may differ from your patient population
- Performance may vary across patient age, sex, and body habitus
- Local clinical validation is essential before any clinical deployment

Full model card: [MedGemma Model Card](../compliance/model-card-medgemma.md)

---

## Switching the Inference Backend

The inference client uses an **OpenAI-compatible REST API**. Which model runs and where the backend finds it is set in the compose files, not in `.env`. How to change it: [Model Switching](model-switching.md).

```bash
curl http://localhost:8002/v1/models
```

shows the model that is running. The authenticated health check at `GET /api/v1/health/detailed` and the page `/dashboard` also report the inference service.

---

## Customising Prompts

| Prompt | Purpose |
|---|---|
| `system` | Role and general rules, for every call |
| `summary` | Both AI buttons of the app |
| `impression` | `POST /api/v1/reports/generate-impression` |
| `comparison` | `POST /api/v1/inference/comparison` |

Admins change them on the settings page; the change applies within 30 seconds and is versioned. The defaults are in `backend/app/prompts.py`. Details: [Prompting](../development/prompting.md).

---

## Data Flow for Privacy Analysis

```
Browser (React)
  │  HTTP POST /api/v1/inference/queue
  │  findings text, links to the frames, study and series data
  ▼
FastAPI Backend
  │  Enqueues the job with these data in Redis (RQ)
  ▼
RQ Worker
  │  Sends prompt + links to vLLM (internal Docker network)
  │  Records the result in inference_jobs and audit_events
  ▼
vLLM / MedGemma
  │  Fetches the rendered frames from Orthanc, answers locally
  ▼
Backend → Browser: suggested text
```

**PHI handling:**
- The pixels go only to vLLM and, for volumes, to the segmenter. Text burned into images goes with them
- Name, date of birth and patient id are not part of the request. The findings text is, and whatever it contains; so are study and series UIDs, study dates and series descriptions
- Redis holds queued jobs with this content, `inference_jobs` the result
- The audit log contains the UIDs, a hash of the input and the first 240 characters of the result, no images
- No data leaves the Docker network during inference, as long as `VLLM_BASE_URL` points to the service in it

---

## Validation & Benchmarking

To validate model performance for your use case:

1. **Collect a reference dataset** — studies with known ground-truth reports (anonymised).
2. **Run inference** — through the API, see the [Validation Guide](validation.md).
3. **Compare outputs** — use NLP metrics (BLEU, ROUGE, BERTScore) or clinical scoring.
4. **Log results** — results and audit events are stored in PostgreSQL for analysis.

Export audit data for analysis:

```bash
docker compose exec -T db psql -U app app \
  -c "\copy (SELECT * FROM audit_events ORDER BY seq) TO STDOUT WITH CSV HEADER" \
  > audit_export.csv
```

`evidence_indices` in the metadata of `inference_completed` names the images the answer
refers to: the position in the list of images sent (`image_refs`), counted from 1.

---

## Contributing AI Improvements

To contribute prompt improvements, model evaluations, or new inference backends:

1. Read the [Contributing Guidelines](../development/contributing.md).
2. Open a GitHub issue describing your proposed change.
3. For prompt changes: edit `backend/app/prompts.py` and include before/after examples in the PR.
4. For a server with another API than OpenAI's: `backend/app/vllm_client.py` is the place where all calls go through.
