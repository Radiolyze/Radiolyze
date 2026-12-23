# Compliance Checklist

Use this checklist to track what is still missing before any use beyond research and teaching. Each item links to the relevant documentation where you can find evidence templates and guidance.

!!! warning "Not an assessment"
    A tick means that the code contains the function or the repository contains the document. It does not mean that a legal requirement is met. A conformity assessment and a legal and clinical evaluation have not been done; they are the job of the manufacturer or operator. See the [Disclaimer](../legal/disclaimer.md).

!!! tip "How to use"
    Work through this checklist with your compliance officer, DPO, and clinical lead. Ticked items exist in the repository. Open items require deployer action before production use.

---

## EU AI Act (Requirements for High-Risk AI Systems)

### Art. 9 — Risk Management

- [x] **Risk management draft exists** — see [Risk Management](risk-management.md)
- [ ] **Formal FMEA completed with clinical input** — use the FMEA table in [Risk Management](risk-management.md); values need clinical validation  
  *Action: Engage radiologist lead and risk management expert to review and sign off.*
- [ ] **Mitigation measures complete** — approval dialog, QA checks, acknowledgement of critical findings and audit log exist; there is no check of left/right  
  *Action: Compare the mitigations in [Risk Management](risk-management.md) with your use.*
- [ ] **Residual risk formally accepted** — document acceptance with signatures from medical director and compliance officer  
  *Action: Print risk-management.md § Residual Risk; obtain sign-off.*
- [ ] **Risk review schedule established** — at minimum: on model update, on incident, annually  
  *Action: Add to operational calendar.*

### Art. 10 — Data Governance

- [ ] **No PHI in application logs** — a rule of the project, nothing filters the logs; request paths in them can contain study and patient IDs  
  *Action: Review the logs, see [Security Hardening](../admin/security-hardening.md).*
- [x] **Audit events contain a hash of the input** — SHA-256 of findings text / audio. The output of the AI is stored as an excerpt of up to 240 characters (see [Audit Logging](audit-logging.md))
- [ ] **GDPR Art. 30 record of processing completed** — use template in [Data Protection](datenschutz.md)  
  *Action: Complete org-specific fields (controller, DPO, legal basis, retention periods).*
- [ ] **Legal basis for processing health data confirmed** — Art. 9(2)(h) or 9(2)(j) as applicable  
  *Action: Confirm with DPO and document in Art. 30 record.*
- [ ] **DICOM anonymisation procedure documented** — required if data used for research/training  
  *Action: See [Data Protection § Anonymisation](datenschutz.md#dicom-anonymisation).*
- [ ] **Data Processing Agreements executed** — for any external processors (cloud backup, monitoring)  
  *Action: Legal review of any third-party data processors.*

### Art. 11 — Technical Documentation

- [x] **Annex IV draft exists** — see [Annex IV](annex-iv.md); entries marked TBD are open
- [x] **Architecture documented** — see [Architecture Overview](../architecture/overview.md)
- [x] **Data flow documented** — see [Data Flow](../architecture/data-flow.md)
- [x] **MedGemma model card** — see [Model Card – MedGemma](model-card-medgemma.md)
- [ ] **Site-specific validation results documented** — required before clinical use  
  *Action: Run validation study on local data; document in [Validation Guide](../research/validation.md).*
- [ ] **Open items from Annex IV § 15 resolved** — FMEA, Art. 30 record, monitoring dashboard, account review  
  *Action: Review Annex IV § 15; assign owners and deadlines.*

### Art. 12 — Automatic Logs (Audit Trail)

- [x] **Audit logger active** — the logging points listed in [Audit Logging](audit-logging.md); changes to templates and guidelines are not recorded
- [x] **Audit events stored in PostgreSQL** — event_type, actor_id, study_id, report_id, timestamp; AI, QA and ASR events also with model_version and input_hash
- [x] **Later changes to the log are detectable** — a hash chain links the events, `GET /api/v1/audit-log/verify` checks it (admins only, `backend/app/audit.py`). It does not prevent changes in the database
- [ ] **Audit log retention configured** — minimum: AI system lifetime  
  *Action: Set retention policy; configure backup (see [Backup & Recovery](../admin/backup-recovery.md)).*
- [ ] **Audit log access restricted** — only admin and compliance roles  
  *Action: Radiologists can read the events of reports and studies at `/api/v1/audit-log`, admins all. Decide whether that fits; see [Security Hardening](../admin/security-hardening.md), step 8.*
- [ ] **Audit export tested** — verify that the export from the database is complete  
  *Action: See [Evidence Overview § Art. 12](evidence-overview.md) for export commands.*

### Art. 13 — Transparency

- [x] **AI status displayed in UI** — status, configured model name and prompt version in the **AI Analysis** section (`src/components/RightPanel/ImpressionPanel.tsx`)
- [ ] **AI disclaimer shown to users** — the reporting screen has an **AI Draft** badge and a warning for demo text, but no general notice on the limits of the AI  
  *Action: Tell users in the onboarding.*
- [x] **User documentation explains AI capabilities and limitations** — see [AI Guide](../doctors/ki-grundlagen.md)
- [ ] **Patient-facing transparency notice** — required if patients interact with system directly  
  *Action: Confirm with legal whether patient-facing notice is required in your jurisdiction.*

### Art. 14 — Human Oversight

- [x] **Every report is signed by a person** — the logged-in radiologist or admin, who must have opened the current version; no auto-sign pathway (`backend/app/services/report_service.py`)
- [x] **AI text is only a suggestion** — it fills empty fields as unsaved text and is editable until the report is signed
- [x] **Critical findings have to be acknowledged before signing** — the system notifies nobody; informing the referring physician stays with the radiologist
- [x] **Fallback on AI failure** — system remains usable when AI inference fails (manual dictation/typing supported)
- [x] **QA check at sign-off** — runs on the saved text; a failed check refuses the signature, a warning does not
- [ ] **Staff trained on human oversight requirements** — radiologists must understand they are responsible for every signed report  
  *Action: Include in onboarding; reference [AI Guide § Responsibility](../doctors/ki-grundlagen.md).*

### Art. 15 — Robustness & Cybersecurity

- [ ] **TLS enabled for all endpoints** — required for production  
  *Action: Use `docker/compose/prod.yml` with a certificate, see [Deployment § Production](../admin/deployment.md#production).*
- [ ] **Default credentials changed** — Orthanc, PostgreSQL, JWT secret  
  *Action: See [Security Hardening § Change Default Credentials](../admin/security-hardening.md).*
- [x] **Rate limiting configured** — logins, dictation uploads, AI jobs and segmentations have limits of their own, everything else a common one (`backend/app/main.py`)
- [x] **Published ports closed by default** — every port listens on `127.0.0.1` until opened with a `*_BIND` variable; `prod.yml` does not publish DB and Redis at all  
  *If you open Orthanc for modalities, restrict who can reach it.*
- [ ] **Penetration test completed** — recommended before production deployment  
  *Action: Engage qualified security firm.*
- [ ] **Dependency vulnerability scan reviewed** — `pip-audit` and `npm audit` (high and critical) block the CI; one exception is documented in `.github/workflows/ci.yml`  
  *Action: See [Evidence Overview § Art. 15](evidence-overview.md) for commands.*
- [ ] **Security hardening checklist completed** — see [Security Hardening](../admin/security-hardening.md)

### Art. 72 — Post-Market Monitoring

- [x] **Drift monitoring exists** — `/api/v1/monitoring/drift` and the page `/monitoring` show QA pass rate, inference failure rate and confidence
- [ ] **Alerting configured** — drift alerts are only recorded and shown, nobody is notified  
  *Action: See [Observability](../operations/observability.md); set alert thresholds.*
- [ ] **Incident response procedure established** — formal process for AI errors or safety events  
  *Action: Adapt [Runbook § Incident Response](../operations/runbook.md) to your organisation.*
- [ ] **Post-market monitoring schedule set** — minimum: quarterly review of drift metrics; annual full review  
  *Action: Add to operational calendar.*

---

## Security Baselines

- [ ] **TLS for all endpoints** — see [Security Hardening](../admin/security-hardening.md)
- [ ] **Strong authentication configured** — JWT secret ≥ 32 bytes; session expiry set
- [ ] **Roles assigned** — `radiologist` and `admin` exist; there is no QA role
- [ ] **Rate limiting active and tested**
- [ ] **Logs reviewed for PHI**
- [x] **Security hardening guide exists** — see [Security Hardening](../admin/security-hardening.md)
- [ ] **Backup procedure tested** — restore from backup verified on test instance  
  *Action: See [Backup & Recovery](../admin/backup-recovery.md) § Verification Plan.*
- [ ] **Access to backup files restricted** — backup directory accessible only to root / backup service account

---

## Before Going Live — Minimum Requirements

These items are the minimum before patient data is processed. They replace neither a conformity assessment nor a clinical evaluation:

1. ✅ Approval dialog (human oversight)
2. 🔲 Default credentials changed (Orthanc, PostgreSQL, JWT)
3. 🔲 TLS enabled
4. 🔲 Audit log retention configured and tested
5. 🔲 GDPR Art. 30 record completed
6. 🔲 Legal basis for health data processing confirmed
7. 🔲 Radiologist staff trained on AI responsibilities
8. 🔲 Backup procedure verified

---

## Related

- [Evidence Overview](evidence-overview.md) — all artefacts with export commands
- [Risk Management](risk-management.md) — FMEA and mitigation measures
- [Data Protection](datenschutz.md) — GDPR compliance
- [Annex IV](annex-iv.md) — full technical documentation template
- [Audit Logging](audit-logging.md) — audit event schema and export
- [Security Hardening](../admin/security-hardening.md) — production security steps
