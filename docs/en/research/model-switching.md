# Model Switching Guide

Step-by-step guide for replacing or upgrading the AI inference backend in Radiolyze.

---

## Supported Backends

Radiolyze uses an OpenAI-compatible chat completions API to talk to the inference backend.

| Backend | Description | Use case |
|---|---|---|
| **vLLM + MedGemma** | Default — GPU-accelerated local inference | GPU server |
| **vLLM + other model** | Any vision model from Hugging Face served via vLLM | Research / experimentation |
| **Another OpenAI-compatible server** | For example Ollama | Only for text, see below |

!!! danger "Only servers you trust"
    The backend sends the findings text and links to the images. **These links contain Orthanc's user name and password**, because the model server fetches the images itself. Never point `VLLM_BASE_URL` to a cloud service or to any server outside your control.

---

## How the Backend is Configured

The model and its address are in the compose files, not in `.env`:

| What | Where | Value |
|---|---|---|
| Model | `command` of `vllm-medgemma` | `google/medgemma-1.5-4b-it` |
| Name under which vLLM offers it | `--served-model-name` in the same command | `medgemma-radiology` |
| Name the backend asks for | `VLLM_MODEL_NAME` and `INFERENCE_MODEL_VERSION` of `backend` and `worker` | `medgemma-radiology` |
| Address | `VLLM_BASE_URL` of `backend` and `worker` | `http://vllm-medgemma:8000/v1` |
| Key, if the server needs one | `VLLM_API_KEY` of `backend` and `worker` | *(none)* |

The two names have to match, otherwise vLLM refuses the request. The name is also what the audit log records as `model_version`, so choose one that identifies the model.

In `.env` you can set `VLLM_TEMPERATURE`, `VLLM_TOP_P`, `VLLM_MAX_TOKENS`, `VLLM_GUIDED_JSON` and `VLLM_SCHEMA_STRICT`.

---

## Switching to Another Model

The model has to accept several images per request and needs a context that fits them.

**1.** Accept the terms of the model on Hugging Face if it is gated, and set `HUGGINGFACE_HUB_TOKEN` in `.env`.

**2.** Write an overlay. It replaces the whole command, so take over the options from `docker-compose.yml`:

```yaml
# docker/compose/my-model.yml
services:
  vllm-medgemma:
    command:
      - serve
      - your-org/your-model
      - --host
      - "0.0.0.0"
      - --port
      - "8000"
      - --max-model-len
      - "32768"
      - --max-num-seqs
      - "4"
      - --gpu-memory-utilization
      - "0.90"
      - --served-model-name
      - your-model-v1
  backend:
    environment: &model
      VLLM_MODEL_NAME: your-model-v1
      INFERENCE_MODEL_VERSION: your-model-v1
  worker:
    environment: *model
```

For several GPUs add `--tensor-parallel-size 2`.

**3.** Start with it. `restart` is not enough, because it does not read the new configuration:

```bash
docker compose -f docker-compose.yml -f docker/compose/gpu.yml -f docker/compose/my-model.yml \
  --profile gpu up -d

docker compose logs -f vllm-medgemma     # until the model is loaded
curl http://localhost:8002/v1/models
```

**4.** Check the prompts. They are written for MedGemma; other models may need other instructions. See [Prompting](../development/prompting.md).

---

## Using Another Server

Set `VLLM_ENABLED: "true"`, `VLLM_BASE_URL` (with `/v1` at the end) and the two names in an overlay for `backend` and `worker`. The server has to

- fetch the images from `http://orthanc:8042` itself; servers outside the Docker network cannot do that,
- understand `response_format` with `json_object`. If it refuses the additional `schema`, set `VLLM_GUIDED_JSON=false` in `.env`.

Ollama only accepts images embedded in the request. It therefore answers when a findings text is sent without images, and for volumes, whose slices are embedded, but not to the AI buttons of the app, which send links to the images.

---

## Testing the New Model

```bash
API=http://localhost:8000/api/v1
curl -c cookies.txt -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"<password>"}' $API/auth/login

curl -b cookies.txt -H 'Content-Type: application/json' \
  -d '{"findings_text":"2.3 cm nodule in the right upper lobe. No effusion."}' $API/inference/queue
curl -b cookies.txt $API/inference/status/<job_id>
```

Then use "AI Analysis" on a study in the app. Check:

- The text is coherent, without invented findings
- `json_schema_valid` in `result.metadata` is `true`
- The evidence images are plausible
- `model_version` is the new name

```bash
docker compose exec db psql -U app app -c \
  "SELECT queued_at, status, model_version, completed_at - started_at AS duration, error_message
   FROM inference_jobs ORDER BY queued_at DESC LIMIT 5"
```

Before using the model for more than experiments, run the [validation](validation.md) again.

---

## After Switching: Drift Monitoring

The page `/monitoring` compares the last days with the ones before: failure rate of the AI jobs, QA pass rate and score. Rising failures point to a problem with prompt, format or memory. Medical quality is not visible there.

```bash
docker compose exec db psql -U app app -c \
  "SELECT queued_at, error_message FROM inference_jobs WHERE status = 'failed' ORDER BY queued_at DESC LIMIT 20"
```

---

## Reverting to Previous Model

Start again without the overlay:

```bash
docker compose -f docker-compose.yml -f docker/compose/gpu.yml --profile gpu up -d
curl http://localhost:8002/v1/models
```

The results of the other model keep its name.

---

## Related

- [MedGemma Deep Dive](medgemma.md) — configuration and structured output
- [Validation Guide](validation.md) — how to benchmark a new model
- [GPU Setup](../admin/gpu-setup.md) — hardware requirements
- [Inference Architecture](../architecture/medgemma-usage.md) — implementation details
- [Audit Logging](../compliance/audit-logging.md) — model version traceability
