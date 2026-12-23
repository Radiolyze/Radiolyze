# Annex IV Technische Dokumentation (Entwurf)

Diese Datei folgt der Struktur von Annex IV (EU AI Act) fuer High-Risk-Systeme.
Sie beschreibt den aktuellen Stand der technischen Dokumentation und markiert
Luecken, die vor einer Konformitaetsbewertung zu schliessen sind. Eine solche hat
nicht stattgefunden.

## 1. Systemidentifikation

- Produktname: Radiolyze Radiologie Reporting
- Anbieter: (TBD Organisation/Legal Entity)
- Version: v0.1.x (Repo-Stand)
- Deployment: On-Prem (Docker Compose), optional GPU Profil
- Kontakt: (TBD Security/Compliance Kontakt)

## 2. Zweckbestimmung (Intended Purpose)

- Assistenzsystem fuer radiologische Befundung und Reporting.
- Unterstuetzung bei Impression/QA/ASR, jedoch keine autonome Diagnose.
- Nutzergruppen: Radiologen, Admins (technischer Betrieb).
- Derzeit ist das Projekt nur fuer Forschung und Lehre gedacht, siehe [Disclaimer](../legal/disclaimer.md). Die Zweckbestimmung fuer einen klinischen Einsatz legt der Hersteller fest.
- Einsatzumfeld: on-prem. Modelle und Images werden bei der Einrichtung heruntergeladen; die KI-Dienste laufen lokal.

## 3. Systemuebersicht

Komponenten und Datenfluss sind dokumentiert in:

- Architektur: `docs/de/architecture/overview.md`
- Datenfluss: `docs/de/architecture/data-flow.md`
- Backend: `docs/de/architecture/backend.md`
- Frontend: `docs/de/architecture/frontend.md`

## 4. Systemdesign & Softwarearchitektur

- Frontend: React + TypeScript (Viewer, Reporting, QA, Templates, Guidelines).
- Orchestrator: FastAPI (Report-Workflow, QA, ASR, Inference Queue).
- Queue/Worker: RQ + Redis (Inference Jobs, Segmentierungen).
- DICOM: Orthanc als Mini-PACS und DICOMweb Provider.
- Storage: Postgres fuer Reports, QA, Audit Events.

## 5. Daten-Governance

- DICOM Datenfluss ueber Orthanc DICOMweb.
- Keine PHI in Logs (Policy, technisch nicht erzwungen; siehe Security).
- Audit Logs enthalten Hashes der Eingabe und einen Auszug der KI-Ausgabe (bis zu 240 Zeichen).
- Der Trainings-Export ersetzt IDs durch Pseudonyme mit Schluessel und trennt nach Patient; siehe [Datenschutz](datenschutz.md#dicom-anonymisierung). Eine Richtlinie fuer die Nutzung ist Aufgabe des Betreibers.

## 6. Modellinformationen

- Inference Model: MedGemma (multimodal), konfigurierbar via ENV.
- ASR: MedASR oder Whisper (lokal).
- Zu jedem KI-Job wird der konfigurierte Modellname gespeichert (Standard `medgemma-radiology`), nicht die genaue Modell-Revision dahinter.
- Model Card: [`model-card-medgemma.md`](model-card-medgemma.md).

## 7. Leistungsmetriken & Validierung

Im Betrieb erhoben:

- QA Pass/Warn/Fail Rate
- Fehlerrate der Inference

Status:

- Messungen der diagnostischen Genauigkeit gibt es nicht, weder fuer das Modell in Radiolyze noch fuer Radiologen, die damit arbeiten.

## 8. Risikoanalyse & Mitigation (Art. 9)

Beispiele fuer identifizierte Risiken:

- Falsche AI-Ausgabe wird als final betrachtet.
- Fehlende oder falsche Voruntersuchungs-Auswahl.
- Datenabfluss/PHI in Logs.

Mitigation:

- Human Oversight (Freigabe-Dialog, Editierbarkeit).
- UI-Transparenz (Status, Modellname, QA-Checks).
- Bestaetigung kritischer Befunde vor der Unterschrift.
- Audit Logging.

## 9. Human Oversight (Art. 14)

- Die KI laeuft nur, wenn ein Benutzer sie startet. Ihr Text ist ein Vorschlag, bis ihn jemand speichert.
- Freigabe-Dialog fuer Report Finalisierung; es unterschreibt der angemeldete Benutzer, der die aktuelle Fassung geoeffnet haben muss.
- Ein unterschriebener Bericht laesst sich nicht aendern, nur durch unterschriebene Nachtraege ergaenzen.
- Fallen Inference oder ASR aus, laesst sich der Bericht von Hand schreiben.

## 10. Logging & Traceability (Art. 12)

- Audit Event Schema: [`audit-logging.md`](audit-logging.md)
- Ereignisse: Report Create/Open/Save/Approve/Export, Nachtraege, kritische Befunde, ASR, QA, Inference, Logins und Konten.
- Metadata: Modellname, Input Hash, Output Summary (gekuerzt).
- Eine Hash-Kette macht nachtraegliche Aenderungen erkennbar (`GET /api/v1/audit-log/verify`); verhindern kann sie sie nicht.

## 11. Cybersecurity & Robustheit (Art. 15)

- HTTPS mit `docker/compose/prod.yml` (nginx, eigenes Zertifikat). Nicht im Standard-Setup.
- AuthN/AuthZ via JWT + RBAC (Radiologe, Admin).
- Veroeffentlichte Ports hoeren auf `127.0.0.1`, bis man sie oeffnet.
- Rate Limiting fuer Logins, Uploads und Inference.
- Security Policy: `docs/de/operations/security.md`

## 12. Post-Market Monitoring (Art. 72)

- Drift Monitoring: QA Trends und Fehler der Inference, siehe 15. Die diagnostische Leistung wird nicht gemessen.
- Incident Prozess (geplant): Severity, Notfall-Patches, Audit Trail.

## 13. Aenderungs- & Release-Management

- Aenderungen stehen in `CHANGELOG.md`.
- Einen Release-Prozess mit Approval Gate gibt es nicht (geplant).

## 14. Anhaenge / Nachweis-Artefakte

- Audit Log Export, QA-Ergebnisse und Modellnamen je Job: aus der Datenbank, siehe [Nachweise-Übersicht](evidence-overview.md)
- Security Konzept (TLS, Auth, RBAC)
- Test Reports: CI-Laeufe (Unit-, Integrations- und End-to-End-Tests)

## 15. Offene Punkte (TODO)

Eine Konformitaetsbewertung wurde nicht begonnen. Offen sind:

- **Risikoanalyse (FMEA/ISO 14971):** Entwurf in [`risk-management.md`](risk-management.md), ohne klinische Pruefung und Freigabe.
- **Daten-Governance:** [`datenschutz.md`](datenschutz.md) beschreibt die Datenfluesse; das Verarbeitungsverzeichnis und die Rechtsgrundlage muss der Betreiber ergaenzen. Von selbst wird nichts geloescht.
- **Model Cards:** vorhanden fuer MedGemma ([`model-card-medgemma.md`](model-card-medgemma.md)), nicht fuer MedASR, Whisper und TotalSegmentator. Eigene Messungen der Qualitaet gibt es nicht.
- **Monitoring:** Drift-Snapshots (`GET /api/v1/monitoring/drift`, Seite `/monitoring`) und Zaehler (`GET /api/v1/metrics`) gibt es. Warnungen werden nur gespeichert und angezeigt, benachrichtigt wird niemand. Die Konfidenz darin sagt derzeit wenig: Das Modell liefert keine, gespeichert wird der eingestellte Standardwert (`VLLM_DEFAULT_CONFIDENCE`).
- **RBAC:** umgesetzt fuer die Rollen `radiologist` und `admin` (`backend/app/deps.py`). Jede Route ausser Health-Check, Login und Logout braucht eine Sitzung. Nur Admins: Konten, QA-Regeln, Leitlinien, Prompts, Trainingsexport, vollstaendiges Audit Log. Eine Oberflaeche fuer Konten und eine QA-Rolle gibt es nicht.
- **Penetrationstest:** nicht durchgefuehrt.
