# Evidence Overview

Artefacts in the repository and the running system that can feed into a conformity assessment, grouped by Article. The list is not complete, and nobody has assessed the artefacts. A conformity assessment has not been done.

---

## How to Use This Page

Each row lists:

- **Artefact** — what the evidence item is
- **Location** — where to find it in the repository or system
- **Format** — file type / export format
- **How to export** — command or UI path to retrieve it

A status on this page says what exists, not whether it is sufficient.

---

## Art. 9 — Risk Management

| Artefact | Location | Format | How to export |
|---|---|---|---|
| Risk Management (draft) | `docs/en/compliance/risk-management.md` | Markdown | Download from repo |
| FMEA Table | `docs/en/compliance/risk-management.md` (§ FMEA) | Markdown table | Copy / print |
| Mitigation Evidence — Human Oversight | `docs/en/compliance/annex-iv.md` § 9 | Markdown | Download from repo |
| Residual Risk (not accepted by anyone yet) | `docs/en/compliance/risk-management.md` (§ Residual Risk) | Markdown | Download from repo |

**Status:** Draft. Formal FMEA with clinical input and acceptance of the residual risks are open items.

---

## Art. 10 — Data Governance

| Artefact | Location | Format | How to export |
|---|---|---|---|
| Data protection description | `docs/en/compliance/datenschutz.md` | Markdown | Download from repo |
| GDPR Record of Processing (Art. 30) | `docs/en/compliance/datenschutz.md` (§ Art. 30) | Markdown table | Download / print |
| PHI-in-logs policy | `docs/en/operations/security.md` | Markdown | Download from repo |
| DICOM anonymisation policy | `docs/en/compliance/datenschutz.md` (§ Anonymisation) | Markdown | Download from repo |
| Training data documentation | `docs/en/research/medgemma.md` (§ Training Data) | Markdown | Download from repo |

**Status:** Draft. Data flows documented; Art. 30 register needs organisation-specific completion.

---

## Art. 11 — Technical Documentation

| Artefact | Location | Format | How to export |
|---|---|---|---|
| Annex IV (draft) | `docs/en/compliance/annex-iv.md` | Markdown | Download from repo |
| System architecture overview | `docs/en/architecture/overview.md` | Markdown + diagrams | Download from repo |
| Data flow diagram | `docs/en/architecture/data-flow.md` | Markdown + diagram | Download from repo |
| MedGemma model card | `docs/en/compliance/model-card-medgemma.md` | Markdown | Download from repo |
| Frontend component docs | `docs/en/components/` | Markdown | Download from repo |
| API schema | `docs/en/api/schemas.md` | Markdown | Download from repo |
| Validation guide (no results) | `docs/en/research/validation.md` | Markdown | Download from repo |

**Status:** Partially complete. Architecture documented; there are no validation results.

---

## Art. 12 — Audit Logging

| Artefact | Location | Format | How to export |
|---|---|---|---|
| Audit log schema | `docs/en/compliance/audit-logging.md` | Markdown | Download from repo |
| Live audit event export | PostgreSQL `audit_events` table | CSV | See command below |
| Audit event count / period report | PostgreSQL `audit_events` table | SQL / CSV | See command below |
| Check of the hash chain | `GET /api/v1/audit-log/verify` (admin) | JSON | See command below |

**Export commands:**

```bash
# Full audit log export (CSV)
docker compose exec -T db psql -U app app \
  -c "\copy (SELECT * FROM audit_events ORDER BY seq) TO STDOUT WITH CSV HEADER" \
  > audit_export_$(date +%Y%m%d).csv

# Count by event type (SQL)
docker compose exec db psql -U app app \
  -c "SELECT event_type, COUNT(*) FROM audit_events GROUP BY event_type ORDER BY COUNT DESC;"

# The API needs a session; with prod.yml use the public https:// address
curl -s -c cookies.txt -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"<password>"}' http://localhost:8000/api/v1/auth/login

# Recompute the hash chain
curl -s -b cookies.txt http://localhost:8000/api/v1/audit-log/verify
```

**Status:** Active. The logging points are listed in [Audit Logging](audit-logging.md); changes to templates and guidelines are not recorded.

---

## Art. 13 — Transparency

| Artefact | Location | Format | How to export |
|---|---|---|---|
| Warning on demo text | Report workspace → AI Analysis | Screenshot | Browser screenshot |
| AI capabilities documentation | `docs/en/doctors/ki-grundlagen.md` | Markdown | Download from repo |
| Model name display in UI | Report workspace → AI Analysis | Screenshot | Browser screenshot |
| Intended purpose (Annex IV § 2) | `docs/en/compliance/annex-iv.md` § 2 | Markdown | Download from repo |

**Status:** The UI shows status, model name and prompt version of an AI result. It has no general notice on the limits of the AI. Formal transparency notice for patient-facing use (if applicable) needs legal review.

---

## Art. 14 — Human Oversight

| Artefact | Location | Format | How to export |
|---|---|---|---|
| Human oversight design description | `docs/en/compliance/annex-iv.md` § 9 | Markdown | Download from repo |
| Approval dialog specification | `docs/en/doctors/workflow-befundung.md` § 7 | Markdown | Download from repo |
| Override / edit capability | `docs/en/doctors/ki-grundlagen.md` (§ Limitations) | Markdown | Download from repo |
| Keyboard shortcut reference | `docs/en/doctors/tastenkuerzel.md` | Markdown | Download from repo |

**Status:** Implemented: approval dialog, AI text as a suggestion, QA checks and acknowledgement of critical findings before signing. Whether this is sufficient oversight in clinical practice has not been evaluated.

---

## Art. 15 — Robustness & Cybersecurity

| Artefact | Location | Format | How to export |
|---|---|---|---|
| Security hardening guide | `docs/en/admin/security-hardening.md` | Markdown | Download from repo |
| Internet usage policy | `docs/en/operations/internet-usage.md` | Markdown | Download from repo |
| Penetration test report | (external) | PDF | Engage qualified security firm |
| Dependency vulnerability scan | Run `pip-audit` / `npm audit` | Text | See command below |
| TLS configuration | `docs/en/admin/security-hardening.md` § TLS | Markdown | Download from repo |

**Dependency scan commands:**

```bash
# Python dependencies
pip-audit --requirement backend/requirements.txt

# Node dependencies
npm audit --audit-level=high
```

**Status:** Hardening documented. `pip-audit` and `npm audit` (high and critical) run in the CI and block it; one exception is documented in `.github/workflows/ci.yml`. A penetration test is an open item.

---

## Art. 72 — Post-Market Monitoring

| Artefact | Location | Format | How to export |
|---|---|---|---|
| Post-market monitoring (drift only, no plan) | `docs/en/compliance/annex-iv.md` § 12 | Markdown | Download from repo |
| Drift monitoring setup | `docs/en/operations/observability.md` | Markdown | Download from repo |
| QA pass rate report | `/api/v1/monitoring/drift` | JSON | `curl -b cookies.txt http://localhost:8000/api/v1/monitoring/drift` (login as in Art. 12) |
| Incident response for outages | `docs/en/operations/runbook.md` § Incident Response | Markdown | Download from repo |

**Status:** Drift monitoring with a page (`/monitoring`) exists. Alerting, a post-market monitoring plan and an incident register are open items.

---

## Security Baselines

| Artefact | Location | Format | How to export |
|---|---|---|---|
| Security policy | `docs/en/operations/security.md` | Markdown | Download from repo |
| Production security checklist | `docs/en/admin/security-hardening.md` (§ Production Security Checklist) | Markdown | Download from repo |
| RBAC role definitions | `docs/en/compliance/annex-iv.md` § 15.5 | Markdown | Download from repo |

---

## Generating a Full Evidence Package

To collect the exportable artefacts in one step (log in first, see Art. 12):

```bash
#!/bin/bash
EXPORT_DIR="./compliance-evidence-$(date +%Y%m%d)"
mkdir -p "$EXPORT_DIR"

# 1. Audit log
docker compose exec -T db psql -U app app \
  -c "\copy (SELECT * FROM audit_events ORDER BY seq) TO STDOUT WITH CSV HEADER" \
  > "$EXPORT_DIR/audit_events.csv"

# 2. Drift metrics
curl -s -b cookies.txt "http://localhost:8000/api/v1/monitoring/drift" \
  > "$EXPORT_DIR/drift_metrics.json"

# 3. Model name (from the last AI job)
docker compose exec -T db psql -U app app -At \
  -c "SELECT metadata FROM audit_events WHERE event_type = 'inference_completed' ORDER BY seq DESC LIMIT 1" \
  > "$EXPORT_DIR/model_name.json"

# 4. Documentation snapshot
cp -r docs/ "$EXPORT_DIR/docs/"

echo "Evidence package written to $EXPORT_DIR"
```

---

## Open Items Summary

| Item | Article | Priority |
|---|---|---|
| Formal FMEA with clinical input | Art. 9 | High |
| Organisation-specific Art. 30 record | Art. 10 | High |
| Site-specific clinical validation results | Art. 11 | High |
| Penetration test report | Art. 15 | High |
| Alerting on drift | Art. 72 | Medium |
| Patient-facing transparency notice | Art. 13 | Medium (if applicable) |
| Formal incident register | Art. 72 | Medium |

---

## Related

- [Compliance Checklist](checklist.md)
- [Annex IV Technical Documentation](annex-iv.md)
- [Audit Logging](audit-logging.md)
- [Risk Management](risk-management.md)
- [EU AI Act Mapping](eu-ai-act-mapping.md)
