---
hide:
  - toc
  - navigation
---

<div class="rl-hero" markdown>

# Radiolyze

**Radiology workflow system with AI-assisted report generation, DICOM viewer,
speech recognition, and audit logging.**

<span class="rl-badge rl-badge--research">:material-flask: Research &amp; Teaching Only</span>

<div class="rl-hero-actions" markdown>
[Get Started &nbsp; :material-rocket-launch:](getting-started/quickstart.md){ .md-button .md-button--primary }
[Doctor's Guide &nbsp; :material-stethoscope:](doctors/index.md){ .md-button }
[GitHub &nbsp; :fontawesome-brands-github:](https://github.com/radiolyze/radiolyze){ .md-button }
</div>

</div>

!!! danger "Research & teaching only — NOT a medical device"
    Radiolyze is **NOT a certified / approved medical device** and is **NOT intended for clinical use or diagnostic purposes**.
    Use it **exclusively for research and education** (anonymised or synthetic data only).

    See the full disclaimer: [Disclaimer](legal/disclaimer.md)

![Radiolyze UI (screenshot)](../assets/screenshot-radiolyze.png)

---

## Where do you want to start?

<div class="grid cards" markdown>

-   :material-stethoscope: **I am a radiologist or physician**

    Learn how to use Radiolyze for daily reporting: DICOM viewer, AI-assisted findings, voice dictation, and approval workflow.

    [:octicons-arrow-right-24: Doctor's Guide](doctors/index.md)

-   :material-rocket-launch: **I am new to the project**

    Get up and running in 5 minutes with Docker and the built-in demo data.

    [:octicons-arrow-right-24: Quickstart](getting-started/quickstart.md)

-   :material-flask: **I am a researcher or AI specialist**

    Understand the AI model (MedGemma), replace the inference backend, validate outputs, and explore the data pipeline.

    [:octicons-arrow-right-24: Researcher Guide](research/index.md)

-   :material-server: **I am an IT administrator**

    Deploy, configure, secure, monitor, and maintain Radiolyze on your own server or in a private cloud.

    [:octicons-arrow-right-24: Administration Guide](admin/index.md)

-   :material-code-braces: **I am a developer**

    Set up the development environment, understand the architecture, and contribute to the codebase.

    [:octicons-arrow-right-24: Development Setup](development/setup.md)

-   :material-scale-balance: **I am a compliance officer**

    See what exists and what is missing: EU AI Act mapping, risk management draft, data protection, evidence artefacts. No conformity assessment has been done.

    [:octicons-arrow-right-24: Compliance Overview](compliance/checklist.md)

</div>

---

## Key Capabilities

<div class="grid cards" markdown>

-   :material-monitor: **DICOM Viewer**

    Cornerstone.js-based stack viewer with tools (zoom, pan, windowing, measurements), series navigation, and prior studies comparison.

    [:octicons-arrow-right-24: Viewer Documentation](components/viewer.md)

-   :material-brain: **AI-Assisted Reporting**

    MedGemma drafts findings and impressions from images and text, on request. The text is a suggestion; the logged-in user edits and signs.

    [:octicons-arrow-right-24: Workflows](workflows/overview.md)

-   :material-microphone: **Voice Dictation (ASR)**

    MedASR or self-hosted Whisper for medical dictation. The text is added to the findings when the recording is stopped.

    [:octicons-arrow-right-24: Fast Reporting Workflow](workflows/fast-report.md)

-   :material-shield-check: **Support for EU AI Act Requirements**

    Audit log with a verifiable hash chain, status and model of every AI result, sign-off by a person. Whether this meets the requirements has not been assessed.

    [:octicons-arrow-right-24: Compliance Documentation](compliance/checklist.md)

</div>

---

## Quick Start

```bash
# Once: credentials for a local sandbox
cp env.dev .env

# Start the full stack (CPU mode, includes demo DICOM data)
docker compose up --build
```

Then open [http://localhost:5173](http://localhost:5173) in your browser and log in with `admin` / `admin`.

For GPU acceleration, production deployment, and other options → [Quickstart Guide](getting-started/quickstart.md)

---

!!! warning "Not production-ready out of the box"
    Radiolyze is a reference implementation. It is **not production-ready** without additional work:
    your own credentials, HTTPS (`docker/compose/prod.yml`), security hardening, and validation.
    See the [Administration Guide](admin/index.md) and [Compliance Checklist](compliance/checklist.md).
