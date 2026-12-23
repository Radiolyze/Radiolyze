# Risk Management (Art. 9)

EU AI Act Article 9 requires a documented, iterative risk management system covering the entire lifecycle of a high-risk AI system. This page is a draft for Radiolyze with an FMEA table. It has not been reviewed by clinical or risk management experts, and nobody has accepted the residual risks.

---

## Regulatory Basis

| Regulation | Requirement |
|---|---|
| EU AI Act Art. 9 | Risk management system: identification, analysis, estimation, evaluation, mitigation |
| ISO 14971:2019 | International standard for medical device risk management |
| MDR 2017/745 | Post-market surveillance and risk requirements for medical devices |

Nobody has classified Radiolyze under the EU AI Act or the MDR. This page uses the requirements for **high-risk AI systems** as a guide. Classification is up to the manufacturer or operator.

---

## Risk Management Process

### 1. Scope

Risks covered:

- AI inference errors (incorrect impression or findings)
- ASR transcription errors (wrong dictation interpretation)
- Missing or incorrect prior study comparison
- Data integrity failures (corrupt DICOM, lost report)
- Unauthorised access to patient data (PHI breach)
- System unavailability (downtime during reporting session)
- Audit log gaps (incomplete traceability)
- User over-reliance on AI output

Risks explicitly out of scope for this document (addressed elsewhere):

- Clinical protocol design (handled by deploying institution)
- Network infrastructure security (handled by institution IT)
- Physical access controls (handled by institution)

### 2. Risk Estimation Criteria

**Severity (S):**

| Level | Description |
|---|---|
| 1 — Negligible | No patient impact; minor inconvenience |
| 2 — Minor | Delayed reporting; no direct patient harm |
| 3 — Moderate | Incorrect report reaches clinician; could influence treatment |
| 4 — Serious | Incorrect diagnosis acted upon; patient harm possible |
| 5 — Critical | Severe patient harm or death |

**Probability (P):**

| Level | Description |
|---|---|
| 1 — Remote | < 1 in 10,000 reports |
| 2 — Unlikely | 1 in 1,000–10,000 reports |
| 3 — Occasional | 1 in 100–1,000 reports |
| 4 — Likely | 1 in 10–100 reports |
| 5 — Frequent | > 1 in 10 reports |

**Risk Priority Number (RPN) = S × P**

| RPN | Action required |
|---|---|
| 1–4 | Accept; monitor |
| 5–9 | Mitigate or accept with documented rationale |
| 10–15 | Mitigate; verify effectiveness |
| 16–25 | Unacceptable; must reduce before deployment |

---

## FMEA Table

| ID | Failure Mode | Effect | S | Cause | P | RPN | Mitigation | Residual S | Residual P | Residual RPN |
|---|---|---|---|---|---|---|---|---|---|---|
| R-01 | AI impression contains incorrect laterality | Radiologist approves incorrect finding | 4 | Model hallucination; image orientation metadata error | 3 | 12 | Radiologist must review before approval. There is no automatic check of left/right | open | open | re-assess |
| R-02 | AI impression misses critical finding (e.g. pneumothorax) | Finding omitted from signed report | 5 | Model limitation; low-confidence finding not surfaced | 2 | 10 | Radiologist reviews images independently; AI output is advisory only and runs only on request. The check for critical findings reads the report text and cannot find what is missing from it | 5 | 1 | 5 |
| R-03 | ASR transcribes wrong organ name | Incorrect dictation in report | 3 | Acoustic similarity; background noise | 3 | 9 | Dictated text is unsaved until the radiologist saves it; editable | 3 | 2 | 6 |
| R-04 | Wrong prior study loaded for comparison | Comparison with unrelated study | 3 | Wrong or shared patient ID in the PACS | 2 | 6 | Only studies with the same patient ID are offered; the user picks one, with description and date shown | 3 | 1 | 3 |
| R-05 | Report saved to wrong patient record | Wrong patient receives report | 5 | UI confusion; session switching | 1 | 5 | Patient shown in the left sidebar and in the sign-off dialog; text, dictation and AI results stay with the report they were started for | 5 | 1 | 5 |
| R-06 | PHI appears in application logs | Data breach; GDPR violation | 4 | Developer error; logging misconfiguration | 2 | 8 | Project rule, review of the logs. No technical filter | 4 | 1 | 4 |
| R-07 | Audit log gap (events missing) | Incomplete traceability; Art. 12 violation | 3 | Database failure; worker crash mid-job | 2 | 6 | Event and change are written in one transaction; failed jobs are repeated and recorded; the hash chain shows gaps; DB backup | 3 | 1 | 3 |
| R-08 | User accepts AI draft without review | Unreviewed report signed | 5 | Workflow pressure; over-trust in AI | 3 | 15 | AI never writes into the report by itself; the signer must have opened the current version; approval dialog shows the text; training | 5 | 2 | 10 |
| R-09 | System unavailable during urgent reporting | Delayed diagnosis | 3 | Docker service crash; infrastructure failure | 2 | 6 | Services restart by themselves with `prod.yml`; health checks; runbook | 3 | 1 | 3 |
| R-10 | Model update changes output characteristics | Unexpected report style or accuracy change | 3 | Uncontrolled model version change | 2 | 6 | Model name fixed in the compose file, configured name recorded per job. The model revision is neither pinned nor recorded; staged rollout is up to the deployer | 3 | 1 | 3 |

!!! note "Completing this table"
    The values above are indicative estimates for the reference implementation. Deploying organisations must conduct a formal FMEA with clinical input from radiologists and risk management experts familiar with the specific deployment context.

---

## Residual Risk

The highest residual RPN assessed so far is **10** (R-08: user accepts AI draft without review). R-01 has to be assessed again: the table used to count on a check of left/right that does not exist.

**Arguments for accepting R-08**, to be decided by the manufacturer or operator: (1) the approval dialog shows the text and asks for confirmation, (2) the signer must have opened the current version, and (3) the AI only makes suggestions. None of this proves that the text was read.

---

## Mitigation Measures

### M-1: Mandatory Human Approval

The AI only suggests text. A report is finalised when the logged-in radiologist or admin confirms the approval dialog with "Approve & Finalize" — there is no auto-sign pathway. The backend refuses the signature if the user has not opened the current version, a QA check fails, or a critical finding is not acknowledged. Afterwards the text cannot be edited, only supplemented by signed addenda.

Implementation: `src/components/Forms/ApprovalDialog.tsx`, `backend/app/services/report_service.py`

### M-2: QA Engine

Rule-based QA checks run on the saved text of every report when it is signed. Built-in checks:

- Findings or impression missing (fails, blocks signing)
- Findings shorter than 50 characters (warning)
- Findings contain "Rundherd": reminder of the Fleischner criteria (warning)

Your own rules for keywords, length and patterns are checked in addition. Left/right and content are not checked. Warnings do not block signing, and users can hide the list in the settings ("Show QA warnings").

Separately, critical findings named in the text have to be acknowledged before signing. Nobody is notified.

Implementation: `backend/app/mock_logic.py`, `backend/app/services/qa_service.py`, `backend/app/critical_findings.py`

### M-3: Audit Trail

Inference, edit, and approval events are written to `audit_events` with user and timestamp, AI events also with model name and input hash. A hash chain makes later changes detectable.

Implementation: `backend/app/audit.py`

### M-4: UI Transparency

After an AI run, the **AI Analysis** section displays:

- The configured model name
- The status (queued / running / completed / failed)
- The text the AI produced, next to the report text
- A warning if it is demo text

The UI does not mark which part of the report text came from the AI.

### M-5: No PHI in Logs

A rule for contributors: no patient names, dates of birth or report texts in application logs. Nothing filters the logs, and request paths can contain study and patient IDs. The security hardening guide includes steps to review the logs.

Reference: [Security Hardening](../admin/security-hardening.md)

---

## Periodic Review

| Review trigger | Action |
|---|---|
| Model version change | Re-evaluate R-02, R-10; update FMEA |
| New QA rule added or removed | Re-evaluate the affected risks |
| Incident or near-miss | Add to FMEA; adjust RPN; implement additional mitigation |
| Annual review | Full FMEA re-assessment with clinical input |
| Regulatory update | Map new requirements; update this document |

---

## ISO 14971 Alignment

| ISO 14971 Process Step | Where it is addressed (draft) |
|---|---|
| Risk analysis | FMEA table (this document) |
| Risk evaluation | RPN threshold (≥ 16 = unacceptable) |
| Risk control | Mitigation measures M-1 through M-5 |
| Residual risk evaluation | Residual RPN in the table above; not accepted by anyone |
| Risk-benefit analysis | Not done |
| Overall residual risk | Not evaluated |
| Risk management review | Periodic review schedule above |
| Production / post-production | Drift monitoring; no post-market surveillance process |

---

## Related

- [Compliance Checklist](checklist.md)
- [Evidence Overview](evidence-overview.md)
- [Annex IV Technical Documentation](annex-iv.md)
- [Audit Logging](audit-logging.md)
- [Post-Market Monitoring](../operations/observability.md)
