# Workflows Overview

Radiolyze is optimised for three core reporting workflows. Choose the one that matches your case:

| Workflow | Best for |
|---|---|
| [Fast Reporting](fast-report.md) | Single routine study (CXR, plain film) |
| [Complex Case](complex-case.md) | CT/MR with multiple series, prior comparison |
| [Batch Reporting](batch-reporting.md) | Many reports, approving several at once |

---

## Common Workflow Pattern

All three workflows follow the same fundamental pattern:

```
1. Select study      ← Worklist sidebar
2. Review images     ← DICOM Viewer (centre panel)
3. Document findings ← Findings Panel (right, voice or typed)
4. Impression        ← Written by you, optionally from an AI draft
5. Save, QA check    ← Automated checks, critical findings
6. Approve           ← Mandatory review and sign-off
```

The status box in the viewer shows whether dictation, AI or QA is running.

---

## Which Workflow Should I Use?

```
Start
 │
 ├─ Is this a chest X-ray or plain film?
 │   └─ YES → Fast Reporting
 │
 ├─ Does the study have multiple series or priors to compare?
 │   └─ YES → Complex Case
 │
 └─ Am I processing a queue of multiple studies back-to-back?
     └─ YES → Batch Reporting
```

---

## AI Assistance in All Workflows

In every workflow, the AI model (MedGemma) is available to:

- **Analyse images** and suggest findings
- **Draft an impression** from your documented findings

The QA checks are fixed rules and do not use the AI.

The AI is optional and runs only when you start it. Its text is a suggestion until you save it.

!!! info "No AI on CPU-only deployments"
    Without the GPU overlay the AI buttons return invented demo text, marked as such. Dictation then needs the Whisper overlay. Typing always works.

---

## Keyboard Shortcuts in All Workflows

| Shortcut | Action |
|---|---|
| `Ctrl + M` | Toggle voice dictation microphone |
| `Ctrl + S` | Save draft |
| `Ctrl + Enter` | Approve report |

Full reference: [Keyboard Shortcuts](../doctors/tastenkuerzel.md)

---

## Audit and Compliance

The audit trail records for every report:

- Who created, opened, saved, exported and approved it, and when
- AI jobs with the name of the model and the start of the text returned
- QA results and acknowledged critical findings

Earlier saved versions of the text are kept in the database, not in the audit trail. The page **History** shows the events. This is meant to support Articles 12 and 14 of the EU AI Act; whether it is sufficient has not been assessed.
