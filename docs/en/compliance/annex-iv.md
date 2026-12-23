# Annex IV Technical Documentation (Draft)

This file follows the structure of Annex IV (EU AI Act) for high-risk systems.
It describes the current state of the technical documentation and highlights
gaps that must be closed before a conformity assessment. None has been done.

## 1. System Identification

- Product name: Radiolyze Radiology Reporting
- Provider: (TBD organisation/legal entity)
- Version: v0.1.x (repo state)
- Deployment: On-prem (Docker Compose), optional GPU profile
- Contact: (TBD security/compliance contact)

## 2. Intended Purpose

- Assistance system for radiological findings and reporting.
- Supports impression / QA / ASR, but does not perform autonomous diagnosis.
- User groups: radiologists, admins (technical operations).
- At present the project is meant for research and teaching only, see the [Disclaimer](../legal/disclaimer.md). The intended purpose for clinical use is to be defined by the manufacturer.
- Deployment environment: on-prem. Models and images are downloaded during setup; the AI services run locally.

## 3. System Overview

Components and data flow are documented in:

- Architecture: `docs/en/architecture/overview.md`
- Data flow: `docs/en/architecture/data-flow.md`
- Backend: `docs/en/architecture/backend.md`
- Frontend: `docs/en/architecture/frontend.md`

## 4. System Design & Software Architecture

- Frontend: React + TypeScript (viewer, reporting, QA, templates, guidelines).
- Orchestrator: FastAPI (report workflow, QA, ASR, inference queue).
- Queue/Worker: RQ + Redis (inference jobs, segmentations).
- DICOM: Orthanc as mini-PACS and DICOMweb provider.
- Storage: Postgres for reports, QA, and audit events.

## 5. Data Governance

- DICOM data flow via Orthanc DICOMweb.
- No PHI in logs (policy, not enforced technically; see security documentation).
- Audit logs contain hashes of the input and an excerpt of the AI output (up to 240 characters).
- The training export replaces ids by keyed pseudonyms and splits by patient; see [Data Protection](datenschutz.md#dicom-anonymisation). A policy for its use is the operator's job.

## 6. Model Information

- Inference model: MedGemma (multimodal), configurable via ENV.
- ASR: MedASR or Whisper (local).
- The configured model name (default `medgemma-radiology`) is recorded with every AI job. The exact model revision behind it is not.
- Model card: [`model-card-medgemma.md`](model-card-medgemma.md).

## 7. Performance Metrics & Validation

Collected during operation:

- QA pass/warn/fail rate
- Inference failure rate

Status:

- There are no measurements of diagnostic accuracy, neither for the model in Radiolyze nor for radiologists working with it.

## 8. Risk Analysis & Mitigation (Art. 9)

Examples of identified risks:

- Incorrect AI output is treated as final.
- Missing or incorrect prior study selection.
- Data leakage / PHI in logs.

Mitigation:

- Human oversight (approval dialog, editability).
- UI transparency (status, model name, QA checks).
- Acknowledgement of critical findings before signing.
- Audit logging.

## 9. Human Oversight (Art. 14)

- The AI runs only when a user starts it. Its text is a suggestion until somebody saves it.
- Approval dialog for report finalisation; the logged-in user signs and must have opened the current version.
- A signed report cannot be edited, only supplemented by signed addenda.
- If inference or ASR fails, the report can be written by hand.

## 10. Logging & Traceability (Art. 12)

- Audit event schema: [`audit-logging.md`](audit-logging.md)
- Events: report create/open/save/approve/export, addenda, critical findings, ASR, QA, inference, logins and accounts.
- Metadata: model name, input hash, output summary (truncated).
- A hash chain makes later changes detectable (`GET /api/v1/audit-log/verify`); it does not prevent them.

## 11. Cybersecurity & Robustness (Art. 15)

- HTTPS with `docker/compose/prod.yml` (nginx, own certificate). Not in the default setup.
- AuthN/AuthZ via JWT + RBAC (radiologist, admin).
- Published ports listen on `127.0.0.1` until opened.
- Rate limiting for logins, uploads and inference.
- Security policy: `docs/en/operations/security.md`

## 12. Post-Market Monitoring (Art. 72)

- Drift monitoring: QA trends and inference failures, see 15.4. Diagnostic performance is not measured.
- Incident process (planned): severity classification, emergency patches, audit trail.

## 13. Change & Release Management

- Changes are listed in `CHANGELOG.md`.
- A release process with an approval gate does not exist (planned).

## 14. Annexes / Evidence Artefacts

- Audit log export, QA results and model names per job: from the database, see [Evidence Overview](evidence-overview.md)
- Security concept (TLS, auth, RBAC)
- Test reports: CI runs (unit, integration and end-to-end tests)

## 15. Conformity Assessment Status

No conformity assessment has been started. This section lists what exists in the
repository and what is missing. Items marked **Deployer action required** are the
job of the manufacturer or the deploying organisation.

### 15.1 Risk Analysis (FMEA / ISO 14971)

**Status: Draft — no clinical review, no sign-off**

A draft FMEA with 10 failure modes is in [`risk-management.md`](risk-management.md).
Its values are estimates of the project. The highest residual risk priority
number among the assessed ones is **10** (R-08: AI draft accepted without review);
R-01 (wrong side) has to be assessed again.

!!! warning "Deployer action required"
    Conduct a formal FMEA review with clinical and risk management experts,
    obtain sign-off, and record the residual risk acceptance decision.

### 15.2 Data Governance

**Status: Draft — organisation-specific entries missing**

[`datenschutz.md`](datenschutz.md) describes which data is processed where, and
contains a template for the record of processing activities.

- **Legal basis:** to be confirmed by the deployer with their DPO.
- **Training data provenance:** Radiolyze performs no pretraining. What Google
  publishes about MedGemma is summarised in [`model-card-medgemma.md`](model-card-medgemma.md).
- **Retention:** nothing is deleted automatically; the deployer sets the periods.
- **PHI in logs:** a rule of the project. Nothing filters the logs, and request
  paths can contain study and patient IDs.

!!! warning "Deployer action required"
    Complete the GDPR Art. 30 Record of Processing Activities template in
    [`datenschutz.md`](datenschutz.md#gdpr-art-30-record-of-processing-activities-template)
    with organisation-specific controller details, DPO contact, and legal basis
    confirmation. Establish Data Processing Agreements with sub-processors.

### 15.3 Model Cards

**Status: Available for MedGemma — no card for MedASR, Whisper and TotalSegmentator**

[`model-card-medgemma.md`](model-card-medgemma.md) covers use, upstream training
data and benchmarks, known limitations, and the configuration in Radiolyze.
There are no measurements of the quality of Radiolyze itself.

### 15.4 KPI / Drift Dashboards

**Status: Available — alerting is a deployer task**

| Component | Implementation |
|---|---|
| `DriftSnapshot` DB model | `backend/app/models.py` |
| Drift scheduler | `backend/app/main.py` (APScheduler, default: 24 h interval) |
| Drift API endpoint | `GET /api/v1/monitoring/drift` |
| Drift page | `/monitoring` in the web app |
| Counters for reports, QA and AI jobs | `GET /api/v1/metrics` |
| Health check endpoint | `GET /api/v1/health/detailed` (authenticated) |

Drift snapshots contain the QA pass rate and score, the inference failure rate
and the average confidence. The confidence is of little use at present: the
model returns none, and the configured default (`VLLM_DEFAULT_CONFIDENCE`) is
stored instead.

!!! warning "Deployer action required"
    Drift alerts are stored in the audit log and shown on the page. Nobody is
    notified. Connect the endpoints to your monitoring and set the thresholds
    (`DRIFT_*_DELTA`).

### 15.5 RBAC Implementation

**Status: Implemented for the roles `radiologist` and `admin`**

| Component | Details |
|---|---|
| Auth provider | JWT (HS256) via `PyJWT`, in an HttpOnly cookie |
| Password hashing | bcrypt; new passwords need at least 12 characters |
| Default | Every route needs a session except health check, login and logout (`backend/app/main.py`) |
| Role check | `require_role()` in `backend/app/deps.py` |
| Radiologist or admin | Reports, inference, annotations, own view of the audit log, drift |
| Admin only | Accounts, QA rules, guidelines, prompts, training export, full audit log and its verification |

There is no user interface for accounts and no QA role.

!!! warning "Deployer action required"
    - Set your own credentials. `ENVIRONMENT=production` refuses the default
      admin password and a weak `JWT_SECRET_KEY`, but does not check the
      passwords of Postgres and Orthanc.
    - Keep `AUTH_REQUIRED=true` (the default).
    - Conduct a penetration test to verify auth enforcement end-to-end.
