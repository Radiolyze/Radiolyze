# Frequently Asked Questions

Questions are grouped by role. Use the search bar or jump to your section:

- [For Radiologists & Physicians](#for-radiologists--physicians)
- [For Administrators](#for-administrators)
- [For Researchers & AI Specialists](#for-researchers--ai-specialists)
- [For Compliance Officers](#for-compliance-officers)
- [General](#general)

---

## For Radiologists & Physicians {#for-radiologists--physicians}

**Do I need technical knowledge to use Radiolyze?**

No. Daily use (opening studies, dictating findings, reviewing AI suggestions, approving reports) requires no technical knowledge. Configuration and deployment are handled by your IT administrator.

---

**How do I start reporting on a study?**

Click a study in the worklist on the left sidebar. The DICOM viewer loads the images in the centre. Dictate your findings in the panel on the right, or click "Edit" and type them. Write the impression, or click "Generate" to receive an AI draft and review it. Save, then click "Approve & Finalize".

Full walkthrough: [Fast Reporting Workflow](workflows/fast-report.md)

---

**The AI draft is wrong. What should I do?**

Click "Edit" and correct or delete it. The draft is only a suggestion and is not part of the report until you save it. The AI is a writing assistant, not a diagnostic authority.

---

**Is the AI making the diagnosis for me?**

No. The AI generates a text suggestion, and only when you ask for it. The radiologist is always responsible for the final report, and the approval step is mandatory. See [What Radiolyze is not](getting-started/index.md#what-radiolyze-is-not).

---

**Can I use my own report templates?**

Not in the app yet. The Templates panel offers three built-in lists of section headings, which "Apply" adds to the findings. Templates of your own can be stored via the API (`/api/v1/report-templates`), but the panel does not show them.

---

**Voice dictation is not recognising me. What do I do?**

Check the following:
1. Microphone is connected and browser permissions are granted.
2. The correct microphone is selected in your browser or OS settings.
3. The ASR service is running (`docker compose ps`): `medasr` with the GPU overlay or `whisper-asr` with the Whisper overlay.
4. The language you speak is set under Settings → Audio & Dictation.
5. Speak clearly and at normal pace.

The text appears only after you stop the recording.

---

**Can I compare with previous studies?**

Yes. The left sidebar lists other studies with the same patient ID. Click "Enable comparison" above the image to open one next to the current study; both scroll together.

---

## For Administrators {#for-administrators}

**What are the minimum hardware requirements?**

| Component | Minimum | Recommended (with AI) |
|---|---|---|
| CPU | 4 cores | 8+ cores |
| RAM | 8 GB | 16–32 GB |
| GPU | Not required | NVIDIA, ≥16 GB VRAM |
| Storage | 20 GB (stack) | 100+ GB (DICOM archive) |
| OS | Linux | Ubuntu 22.04 LTS |
| Docker | 24.x + Compose v2 | Latest stable |

---

**Does Radiolyze require an internet connection?**

No — after initial setup it can run fully air-gapped. An internet connection is needed at setup time to pull Docker images and, if using MedGemma, to download the model from Hugging Face. After that, all processing is local.

See [Internet Usage Policy](operations/internet-usage.md) for details.

---

**How do I enable GPU acceleration?**

Install the NVIDIA Container Toolkit and use the GPU Docker Compose overlay:

```bash
sudo ./scripts/setup-nvidia-docker.sh
docker compose -f docker-compose.yml -f docker/compose/gpu.yml --profile gpu up --build
```

For AMD GPUs use the ROCm overlay. See [Quickstart](getting-started/quickstart.md#optional-enable-gpu--ai-nvidia).

---

**Is Radiolyze production-ready out of the box?**

No. The default setup is a reference implementation suitable for evaluation and development. It is **not intended for clinical use**. For production-like deployments you must configure:

- HTTPS (`docker/compose/prod.yml` and a certificate)
- Your own credentials and user accounts
- Firewall and network isolation
- Backup and recovery
- Security hardening

See the [Administration Guide](admin/index.md) and [Compliance Checklist](compliance/checklist.md).

---

**Can I run Radiolyze on-premises?**

Yes. The architecture is designed for on-premises or private cloud deployment. All services run in Docker containers, the AI included; no external service is called during operation.

---

**How do I load my own DICOM studies?**

Send studies to the Orthanc PACS via:
- **DICOM C-STORE** — configure your modality to send to port 4242.
- **DICOMweb STOW-RS** — `POST /dicom-web/studies` on the Orthanc endpoint (port 8042).
- **Orthanc UI** — drag and drop DICOM files at `http://localhost:8042`.

Both ports listen on the server itself only. Open them for other machines with `ORTHANC_DICOM_BIND` and `ORTHANC_HTTP_BIND`, see [Deployment Guide](admin/deployment.md#ports).

---

**How do I change the default Orthanc credentials?**

Set `ORTHANC_USERNAME` and `ORTHANC_PASSWORD` in your `.env` file. Orthanc and every service that talks to it, including the frontend's `/dicom-web` proxy, read them from there. Do not use the `VITE_DICOM_WEB_*` variables for this: everything prefixed `VITE_` is compiled into the JavaScript that every visitor downloads. Never use the default `orthanc/orthanc` credentials in production.

---

**How do I back up patient data?**

With `scripts/backup.sh <target directory>`. It saves the database (reports, audit events, accounts), the DICOM archive, the segmentations and the configuration; `scripts/restore.sh` brings them back. See [Backup and Recovery](admin/backup-recovery.md).

Test restores regularly. Document retention periods to meet local regulatory requirements.

---

## For Researchers & AI Specialists {#for-researchers--ai-specialists}

**Which AI model does Radiolyze use?**

The default AI model is [MedGemma 1.5 4B](https://huggingface.co/google/medgemma-1.5-4b-it) by Google — a multimodal model trained on medical images and texts. It is served via [vLLM](https://github.com/vllm-project/vllm) with an OpenAI-compatible API.

See [MedGemma Model Guide](research/index.md) for capabilities and limitations.

---

**Can I replace MedGemma with a different model?**

Yes. The inference client (`backend/app/vllm_client.py`) uses an OpenAI-compatible API. A model behind another endpoint of this kind can be used by changing `VLLM_BASE_URL`, `VLLM_MODEL_NAME` and `INFERENCE_MODEL_VERSION` for `backend` and `worker`. `docker-compose.yml` sets them to fixed values, so change them there or in an overlay, not in `.env`. The endpoint has to accept images.

See [Switching the Inference Backend](research/index.md#switching-the-inference-backend).

---

**Where can I find the model's performance data?**

The [MedGemma Model Card](compliance/model-card-medgemma.md) lists Google's benchmark results, limitations, and bias considerations. Radiolyze itself has not been measured. For validation guidance, see the [Validation Guide](research/validation.md).

---

**How is patient data protected during AI inference?**

Images are sent to the vLLM inference service running locally — no external API calls are made. They travel over the internal Docker network, together with the findings text, study dates and series descriptions. Name and patient ID are not added, but whatever the text says or is burnt into the images goes along. The audit log records a hash of the input and the first 240 characters of the answer, no image data.

---

**Can I customise the prompts used for AI reporting?**

Yes, as an admin under **Settings → Prompt Configuration**. Every saved prompt becomes a new version in the database; the change takes effect within about 30 seconds. The texts in `backend/app/prompts.py` are only the defaults for the first start.

---

## For Compliance Officers {#for-compliance-officers}

**How does Radiolyze comply with the EU AI Act?**

That has not been assessed. A conformity assessment and a legal and clinical evaluation are the job of the manufacturer or operator and have not been done. These functions are meant to support the requirements for high-risk AI systems:

| Article | Requirement | Implementation |
|---|---|---|
| Art. 9 | Risk Management | Draft FMEA ([Risk Management](compliance/risk-management.md)), QA checks |
| Art. 10 | Data Governance | On-prem DICOM (Orthanc), pseudonyms and split by patient in the training export |
| Art. 12 | Logging & Traceability | Audit log with a verifiable hash chain |
| Art. 13 | Transparency | Status, model name and prompt version in UI |
| Art. 14 | Human Oversight | AI text as a suggestion, sign-off by the logged-in user |
| Art. 15 | Robustness | Failed AI jobs are shown as failed; HTTPS with `prod.yml` |
| Art. 72 | Post-Market Monitoring | Drift snapshots and a page for them; no notification |

Full mapping: [EU AI Act Mapping](compliance/eu-ai-act-mapping.md)

---

**Where are the audit logs stored?**

Audit events are stored in the PostgreSQL `audit_events` table. Each event records timestamp, user, event type, report and study ID; AI events also the name of the model, a hash of the input data, the first 240 characters of the answer, and usually the duration. Radiologists see the events of reports and studies on the page **History**, admins all.

---

**Can I export the audit logs?**

Yes, from the database:

```bash
docker compose exec -T db psql -U app app \
  -c "\copy (SELECT * FROM audit_events ORDER BY seq) TO STDOUT WITH CSV HEADER" \
  > audit_export.csv
```

This writes all audit events as CSV. Keep the file where only admin and compliance roles can read it.

See [Audit Logging](compliance/audit-logging.md) for the full schema.

---

**Is Radiolyze a medical device under MDR?**

No. Radiolyze is **not** a certified / approved medical device and is **not intended for clinical use or diagnostic purposes**.
It is provided **exclusively for research and education**.

See: [Disclaimer](legal/disclaimer.md)

---

**What technical documentation is available for regulators?**

- [Annex IV Technical Documentation](compliance/annex-iv.md)
- [Model Card (MedGemma)](compliance/model-card-medgemma.md)
- [EU AI Act Mapping](compliance/eu-ai-act-mapping.md)
- [Audit Logging Implementation](compliance/audit-logging.md)
- [Architecture Overview](architecture/overview.md)

---

## General {#general}

**What languages does the documentation support?**

English and German. Use the language switcher in the top navigation bar.

---

**Where do I report bugs or request features?**

Open an issue on [GitHub](https://github.com/radiolyze/radiolyze/issues). See [Contributing Guidelines](development/contributing.md) for the process.

---

**What licence does Radiolyze use?**

Proprietary — all rights reserved, according to the README. The repository contains no `LICENSE` file.
