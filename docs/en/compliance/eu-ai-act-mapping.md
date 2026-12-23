# EU AI Act Mapping

This table maps requirements to the components that are meant to support them. It does not say that a requirement is met; that has not been assessed.

| Article | Requirement | Implementation |
| --- | --- | --- |
| Art. 9 | Risk Management | Draft FMEA, QA checks, acknowledgement of critical findings |
| Art. 10 | Data Governance | Pseudonyms and split by patient in the training export; dataset documentation by whoever trains |
| Art. 11 | Technical Documentation | Architecture docs, model card, tests |
| Art. 12 | Logs | Audit log in PostgreSQL with a verifiable hash chain |
| Art. 13 | Transparency | Status, model name, and evidence images of an AI result in the UI |
| Art. 14 | Human Oversight | AI text as a suggestion, sign-off by the logged-in user |
| Art. 15 | Robustness | Failed AI jobs are shown as failed; reporting works without AI |
| Art. 72 | Monitoring | Drift snapshots; a runbook for outages, but no process for AI errors |
| Annex IV | Technical Documentation | `docs/en/compliance/annex-iv.md` (draft) |

## Evidence Artefacts (Examples)

- Audit log export (CSV from the database)
- QA results (table `qa_results`)
- Model names per AI job (table `inference_jobs`)
- Pen test report (does not exist yet)
- Annex IV documentation (draft)
