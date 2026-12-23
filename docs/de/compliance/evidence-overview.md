# Nachweise-Übersicht

Artefakte im Repository und im laufenden System, die in eine Konformitätsbewertung einfließen können, gruppiert nach Artikel. Die Liste ist nicht vollständig, und niemand hat die Artefakte bewertet. Eine Konformitätsbewertung hat nicht stattgefunden.

---

## Anleitung

Jede Zeile enthält:

- **Artefakt** — was das Nachweis-Element ist
- **Fundort** — wo es im Repository oder System zu finden ist
- **Format** — Dateityp / Exportformat
- **Export** — Befehl oder UI-Pfad zum Abrufen

Ein Status auf dieser Seite sagt, was vorhanden ist, nicht ob es ausreicht.

---

## Art. 9 — Risikomanagement

| Artefakt | Fundort | Format | Export |
|---|---|---|---|
| Risikomanagement (Entwurf) | `docs/en/compliance/risk-management.md` | Markdown | Aus Repository herunterladen |
| FMEA-Tabelle | `docs/en/compliance/risk-management.md` (§ FMEA) | Markdown-Tabelle | Kopieren / drucken |
| Mitigationsnachweis — Menschliche Aufsicht | `docs/en/compliance/annex-iv.md` § 9 | Markdown | Aus Repository herunterladen |
| Restrisiko (von niemandem akzeptiert) | `docs/en/compliance/risk-management.md` (§ Restrisiko) | Markdown | Aus Repository herunterladen |

**Status:** Entwurf. Formale FMEA mit klinischem Input und Akzeptanz der Restrisiken sind offene Punkte.

---

## Art. 10 — Daten-Governance

| Artefakt | Fundort | Format | Export |
|---|---|---|---|
| Beschreibung zum Datenschutz | `docs/en/compliance/datenschutz.md` | Markdown | Aus Repository herunterladen |
| DSGVO-Verarbeitungsverzeichnis (Art. 30) | `docs/en/compliance/datenschutz.md` (§ Art. 30) | Markdown-Tabelle | Herunterladen / drucken |
| PHI-in-Logs-Richtlinie | `docs/en/operations/security.md` | Markdown | Aus Repository herunterladen |
| DICOM-Anonymisierungsrichtlinie | `docs/en/compliance/datenschutz.md` (§ Anonymisierung) | Markdown | Aus Repository herunterladen |
| Trainingsdaten-Dokumentation | `docs/en/research/medgemma.md` (§ Trainingsdaten) | Markdown | Aus Repository herunterladen |

**Status:** Entwurf. Datenflüsse dokumentiert; Art.-30-Register benötigt organisationsspezifische Vervollständigung.

---

## Art. 11 — Technische Dokumentation

| Artefakt | Fundort | Format | Export |
|---|---|---|---|
| Annex IV (Entwurf) | `docs/en/compliance/annex-iv.md` | Markdown | Aus Repository herunterladen |
| Systemarchitektur-Übersicht | `docs/en/architecture/overview.md` | Markdown + Diagramme | Aus Repository herunterladen |
| Datenfluss-Diagramm | `docs/en/architecture/data-flow.md` | Markdown + Diagramm | Aus Repository herunterladen |
| MedGemma-Modellkarte | `docs/en/compliance/model-card-medgemma.md` | Markdown | Aus Repository herunterladen |
| Validierungsleitfaden (keine Ergebnisse) | `docs/en/research/validation.md` | Markdown | Aus Repository herunterladen |

**Status:** Teilweise abgeschlossen. Architektur dokumentiert; Validierungsergebnisse gibt es nicht.

---

## Art. 12 — Audit-Logging

| Artefakt | Fundort | Format | Export |
|---|---|---|---|
| Audit-Log-Schema | `docs/en/compliance/audit-logging.md` | Markdown | Aus Repository herunterladen |
| Live-Audit-Event-Export | PostgreSQL `audit_events`-Tabelle | CSV | Siehe Befehl unten |
| Audit-Event-Anzahl / Periodenreport | PostgreSQL `audit_events`-Tabelle | SQL / CSV | Siehe Befehl unten |
| Prüfung der Hash-Kette | `GET /api/v1/audit-log/verify` (Admin) | JSON | Siehe Befehl unten |

**Export-Befehle:**

```bash
# Vollständiger Audit-Log-Export (CSV)
docker compose exec -T db psql -U app app \
  -c "\copy (SELECT * FROM audit_events ORDER BY seq) TO STDOUT WITH CSV HEADER" \
  > audit_export_$(date +%Y%m%d).csv

# Anzahl nach Event-Typ (SQL)
docker compose exec db psql -U app app \
  -c "SELECT event_type, COUNT(*) FROM audit_events GROUP BY event_type ORDER BY COUNT DESC;"

# Die API braucht eine Sitzung; mit prod.yml die öffentliche https://-Adresse verwenden
curl -s -c cookies.txt -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"<password>"}' http://localhost:8000/api/v1/auth/login

# Hash-Kette nachrechnen
curl -s -b cookies.txt http://localhost:8000/api/v1/audit-log/verify
```

**Status:** Aktiv. Die Logging-Punkte stehen in [Audit Logging](audit-logging.md); Änderungen an Templates und Leitlinien werden nicht protokolliert.

---

## Art. 13 — Transparenz

| Artefakt | Fundort | Format | Export |
|---|---|---|---|
| Warnung bei Demo-Text | Befundungs-Workspace → KI-Analyse | Screenshot | Browser-Screenshot |
| KI-Fähigkeits-Dokumentation | `docs/en/doctors/ki-grundlagen.md` | Markdown | Aus Repository herunterladen |
| Anzeige des Modellnamens in UI | Befundungs-Workspace → KI-Analyse | Screenshot | Browser-Screenshot |

**Status:** Die UI zeigt Status, Modellname und Prompt-Version eines KI-Ergebnisses. Einen allgemeinen Hinweis auf die Grenzen der KI hat sie nicht.

---

## Art. 14 — Menschliche Aufsicht

| Artefakt | Fundort | Format | Export |
|---|---|---|---|
| Menschliche-Aufsicht-Design-Beschreibung | `docs/en/compliance/annex-iv.md` § 9 | Markdown | Aus Repository herunterladen |
| Freigabe-Dialog-Spezifikation | `docs/en/doctors/workflow-befundung.md` § 7 | Markdown | Aus Repository herunterladen |
| Override-/Bearbeitungsfähigkeit | `docs/en/doctors/ki-grundlagen.md` (§ Einschränkungen) | Markdown | Aus Repository herunterladen |

**Status:** Umgesetzt: Freigabe-Dialog, KI-Text als Vorschlag, QA-Prüfungen und Bestätigung kritischer Befunde vor der Unterschrift. Ob das in der klinischen Praxis als Aufsicht ausreicht, wurde nicht bewertet.

---

## Art. 15 — Robustheit & Cybersicherheit

| Artefakt | Fundort | Format | Export |
|---|---|---|---|
| Security-Hardening-Leitfaden | `docs/en/admin/security-hardening.md` | Markdown | Aus Repository herunterladen |
| Internetzutzungs-Richtlinie | `docs/en/operations/internet-usage.md` | Markdown | Aus Repository herunterladen |
| Penetrationstest-Bericht | (extern) | PDF | Qualifizierten Sicherheitsdienstleister beauftragen |
| Abhängigkeits-Schwachstellen-Scan | `pip-audit` / `npm audit` ausführen | Text | Siehe Befehl unten |

```bash
# Python-Abhängigkeiten
pip-audit --requirement backend/requirements.txt

# Node-Abhängigkeiten
npm audit --audit-level=high
```

**Status:** Hardening dokumentiert. `pip-audit` und `npm audit` (hoch und kritisch) laufen in der CI und blockieren sie; eine Ausnahme ist in `.github/workflows/ci.yml` dokumentiert. Ein Penetrationstest ist offen.

---

## Art. 72 — Post-Market-Monitoring

| Artefakt | Fundort | Format | Export |
|---|---|---|---|
| Post-Market-Monitoring (nur Drift, kein Plan) | `docs/en/compliance/annex-iv.md` § 12 | Markdown | Aus Repository herunterladen |
| Drift-Monitoring-Setup | `docs/en/operations/observability.md` | Markdown | Aus Repository herunterladen |
| QA-Pass-Rate-Bericht | `/api/v1/monitoring/drift` | JSON | `curl -b cookies.txt http://localhost:8000/api/v1/monitoring/drift` (Login wie bei Art. 12) |
| Incident Response bei Ausfällen | `docs/en/operations/runbook.md` § Incident Response | Markdown | Aus Repository herunterladen |

**Status:** Drift-Monitoring mit einer Seite (`/monitoring`) gibt es. Alarmierung, ein Post-Market-Monitoring-Plan und ein Incident-Register sind offene Punkte.

---

## Nachweispaket generieren

Vorher anmelden, siehe Art. 12:

```bash
#!/bin/bash
EXPORT_DIR="./compliance-evidence-$(date +%Y%m%d)"
mkdir -p "$EXPORT_DIR"

# 1. Audit-Log
docker compose exec -T db psql -U app app \
  -c "\copy (SELECT * FROM audit_events ORDER BY seq) TO STDOUT WITH CSV HEADER" \
  > "$EXPORT_DIR/audit_events.csv"

# 2. Drift-Metriken
curl -s -b cookies.txt "http://localhost:8000/api/v1/monitoring/drift" \
  > "$EXPORT_DIR/drift_metrics.json"

# 3. Dokumentations-Snapshot
cp -r docs/ "$EXPORT_DIR/docs/"

echo "Nachweispaket erstellt: $EXPORT_DIR"
```

---

## Offene Punkte

| Punkt | Artikel | Priorität |
|---|---|---|
| Formale FMEA mit klinischem Input | Art. 9 | Hoch |
| Organisationsspezifisches Art.-30-Register | Art. 10 | Hoch |
| Standortspezifische klinische Validierungsergebnisse | Art. 11 | Hoch |
| Penetrationstest-Bericht | Art. 15 | Hoch |
| Alarmierung bei Drift | Art. 72 | Mittel |
| Formales Incident-Register | Art. 72 | Mittel |

---

## Verwandte Seiten

- [Compliance-Checkliste](checklist.md)
- [Annex IV Technische Dokumentation](annex-iv.md)
- [Audit Logging](audit-logging.md)
- [Risikomanagement](risk-management.md)
- [EU-KI-Verordnung-Mapping](eu-ai-act-mapping.md)
