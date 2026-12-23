# Data Protection & Privacy (GDPR / Art. 10)

This page describes how Radiolyze processes personal data and gives templates for the documentation under GDPR and EU AI Act Article 10 (data governance requirements for high-risk AI systems). It is not a legal assessment; none has been done.

---

## Regulatory Basis

| Regulation | Requirement |
|---|---|
| GDPR Art. 5 | Data minimisation, purpose limitation, storage limitation |
| GDPR Art. 9 | Special category data (health data) — explicit legal basis required |
| GDPR Art. 30 | Record of processing activities (controller obligation) |
| GDPR Art. 32 | Technical and organisational measures (TOMs) |
| EU AI Act Art. 10 | Data governance for training, validation, testing data |
| EU AI Act Art. 10(5) | Special category health data in training — strict conditions |

!!! warning "Deployer responsibility"
    Radiolyze is a software system. The deploying healthcare organisation is the **data controller** under GDPR. This document describes the system's built-in privacy controls; the deployer must complete the organisation-specific sections (legal basis, DPO contact, Art. 30 entries) before going live. At present the project is meant for research and teaching with anonymised or synthetic data only, see the [Disclaimer](../legal/disclaimer.md).

---

## Categories of Personal Data Processed

| Data Category | GDPR Classification | Where Processed | Retention |
|---|---|---|---|
| DICOM image data (radiological images) | Special category (health) Art. 9 | Orthanc PACS | Per clinical policy |
| Patient demographics (name, DOB, patient ID) | Personal data + health data | Orthanc; the patient ID also in the report DB | Per clinical policy |
| Radiology reports, earlier versions and AI texts | Special category (health) Art. 9 | PostgreSQL | Per clinical policy |
| Segmentations (masks, 3D models, CT volume) | Special category (health) Art. 9 | Volume `seg-data` | Until deleted |
| Job data and image frames for AI jobs | Special category (health) Art. 9 | Redis | Temporary: frames 5 min, results 1 h, failed jobs 7 days (defaults) |
| Audit event metadata | Personal data (actor_id, study_id, excerpts of AI texts) | PostgreSQL | To be set by the deployer |
| ASR audio inputs | Potentially personal | In memory, larger files in a temporary file during the request | Not kept |
| Application logs, request traces | Can contain user, study and patient IDs | Docker logs, Jaeger (in memory) | As per log retention policy |

Radiolyze deletes none of the permanent data by itself.

---

## Legal Basis for Processing

Under GDPR Art. 9(2), processing special category health data requires one of the following:

- **Art. 9(2)(h)**: Processing for medical diagnosis, treatment, or healthcare management by or under the responsibility of a professional subject to professional secrecy
- **Art. 9(2)(j)**: Processing for scientific research (for research use)

The deploying organisation must document the applicable legal basis in their Art. 30 record and ensure that the use of Radiolyze AI assistance falls within the scope of the radiologist's professional responsibilities.

---

## GDPR Art. 30 — Record of Processing Activities (Template)

Complete this table for your organisation:

| Field | Value |
|---|---|
| Controller name | *(Organisation name)* |
| Controller contact | *(Name, address, email)* |
| DPO contact | *(Name, email — if DPO required)* |
| Processing purpose | AI-assisted radiology reporting; clinical workflow support |
| Legal basis | Art. 9(2)(h) — healthcare management *(confirm with DPO)* |
| Data subjects | Patients whose radiological studies are reported using Radiolyze |
| Data categories | Radiological images; reports; patient demographics; audit logs |
| Recipients | Radiologists, QA staff, IT admins (internal); no external data transfer |
| Third country transfers | None — on-premises deployment; no cloud egress |
| Retention | Clinical data: per national health records law; audit logs: per Art. 12 |
| TOMs | See Technical and Organisational Measures below |

---

## Technical and Organisational Measures (TOMs)

### Technical Measures

| Measure | Implementation |
|---|---|
| Encryption in transit | TLS 1.2+ to the browser with `docker/compose/prod.yml`; not in the default setup. Traffic between the containers and DICOM (port 4242) is not encrypted |
| Encryption at rest | Managed by host OS / storage layer (institution responsibility) |
| Authentication | JWT-based session auth (default 8 h); new passwords need at least 12 characters |
| Authorisation | RBAC — roles radiologist and admin. Radiologists see all studies and reports; there is no restriction per patient |
| PHI in logs | Rule of the project: no patient name, DOB, or report text in logs. Not enforced technically; request paths can contain study and patient IDs |
| Audit trail | Audit events in PostgreSQL, linked by a hash chain. Later changes are detectable (`GET /api/v1/audit-log/verify`), not impossible |
| Network | Published ports listen on `127.0.0.1` until opened; `prod.yml` does not publish DB and Redis |
| Rate limiting | Limits for logins, uploads and inference |

### Organisational Measures

| Measure | Deployer action required |
|---|---|
| Data Protection Officer | Appoint DPO if required; register contact |
| Staff training | Train staff on PHI handling and Radiolyze privacy controls |
| Access control review | Periodic review of user accounts and role assignments |
| Incident response | Maintain GDPR breach notification procedure (72-hour reporting) |
| Data Processing Agreement | Execute DPA with any processors (cloud backup, monitoring) |
| Backup encryption | Encrypt all backups at rest; control access to backup media |

---

## PHI Handling in Radiolyze

### What Radiolyze Does NOT Store

- Audio from dictation (discarded after transcription; only a hash is written to the audit log)

### What Radiolyze Stores

- DICOM files in Orthanc (standard DICOM — includes patient demographics in tags)
- Radiology reports in PostgreSQL (findings, impression, addenda, earlier versions; with patient_id and study_id)
- AI texts in PostgreSQL (table `inference_jobs`)
- Audit events in PostgreSQL (actor_id, study_id, input_hash, and the first 240 characters of AI texts, which can contain what the findings say)
- Segmentations in the volume `seg-data`
- Backups made with `scripts/backup.sh` (contain all of this)

### Input Hashing

Audit events store SHA-256 hashes of AI inputs (findings text, audio) rather than the raw data. The hash shows whether two inputs were the same. See `backend/app/utils/hashing.py`.

---

## DICOM Anonymisation

For research use, training data preparation, or export to third parties, DICOM files must be anonymised before leaving the clinical environment.

### Built in: the training export

`POST /api/v1/training/export` (admins, page "Training export") de-identifies unless `anonymize` is `false`:

- Study, series and instance ids are replaced by keyed tokens (HMAC-SHA-256). Without `PSEUDONYM_KEY` every export gets a random key that nobody keeps, so its tokens cannot be linked to the ids or to another export. With `PSEUDONYM_KEY` the tokens stay the same, and whoever has the key can link them: the data is pseudonymised, not anonymous.
- Free-text notes are left out. Labels are exported as entered.
- **The pixels are not changed.** Names burnt into an image are still in it.
- All images of a patient are either training or validation data, never both.

Datasets exported by earlier versions used a public formula and have to be treated as identifiable.

Radiolyze does not de-identify DICOM files. Recommended tools:

| Tool | Use case |
|---|---|
| [Orthanc anonymisation](https://book.orthanc-server.com/users/anonymization.html) | Anonymise via Orthanc REST API |
| `pydicom` + DICOM PS3.15 Annex E profile | Scripted batch anonymisation |
| CTP (Clinical Trials Processor) | Hospital-grade DICOM de-identification pipeline |

**Before any export of DICOM data for research or training:**

1. Apply a validated DICOM de-identification profile (PS3.15 Annex E or stricter)
2. Verify no burnt-in patient identifiers remain in pixel data (CR/DX modalities are higher risk)
3. Document the anonymisation run in the Art. 30 record
4. Store anonymised data separately from clinical data

---

## EU AI Act Art. 10 — Training Data Governance

MedGemma (the AI model used in Radiolyze) was trained by Google. Training data governance documentation is the responsibility of the model provider.

For the Radiolyze deployment layer:

| Requirement | Status |
|---|---|
| Training data — model provider documentation | Google's model card (see [Model Card – MedGemma](model-card-medgemma.md)) |
| Split into training and validation data | By patient (`app/services/training_export/split.py`) |
| Fine-tuning on local data | Not performed in reference implementation; if done, Art. 10 full documentation required |
| Validation data | None. Site-specific validation required before clinical use (see `docs/en/research/validation.md`) |
| Test data | None. Keep it separate from training and validation; patient data only with appropriate legal basis |

If you fine-tune the model on local patient data, you must:
- Document the dataset (size, demographics, labelling process)
- Ensure appropriate legal basis for using patient data in training
- Conduct bias analysis across patient subgroups
- Re-run validation on held-out data

---

## Data Subject Rights

Under GDPR Chapter III, patients have rights to access, rectification, erasure, and portability of their data.

| Right | Mechanism in Radiolyze |
|---|---|
| Access | Report export (SR, PDF via API); DICOM export from Orthanc; audit events of a study via `GET /api/v1/audit-log?study_id=…` |
| Rectification | Drafts can be edited. A signed report is corrected by an addendum |
| Erasure (right to be forgotten) | No function in the app. Manually: study and stored SR in Orthanc, rows in the database, segmentations, backups. Deleting audit events breaks the hash chain, and the check then reports a gap |
| Portability | DICOM export from Orthanc; report export via API |
| Restriction of processing | No function in the app |

!!! danger "Erasure procedure"
    Deleting patient data for erasure requests must be coordinated with the institution's legal and clinical records teams. There may be conflicting obligations (clinical records retention laws). Do not delete data without legal guidance.

---

## Breach Notification

Under GDPR Art. 33, data breaches involving personal data must be reported to the supervisory authority within 72 hours if they pose a risk to individuals.

Relevant breach scenarios for Radiolyze:

- PHI found in application logs (check log aggregator immediately)
- Unauthorised access to PostgreSQL or Orthanc
- Backup media lost or stolen
- Ransomware affecting the Radiolyze server

For each scenario: isolate affected systems, preserve audit logs, notify DPO immediately, follow institution breach response procedure.

---

## Related

- [Security Hardening](../admin/security-hardening.md)
- [Audit Logging](audit-logging.md)
- [Risk Management](risk-management.md)
- [Evidence Overview](evidence-overview.md)
- [Internet Usage Policy](../operations/internet-usage.md)
