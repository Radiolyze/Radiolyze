# EU AI Act Mapping

Diese Tabelle ordnet die Anforderungen den Komponenten zu, die sie unterstuetzen sollen. Sie sagt nicht, dass eine Anforderung erfuellt ist; das wurde nicht bewertet.

| Artikel | Anforderung | Umsetzung |
| --- | --- | --- |
| Art. 9 | Risk Management | FMEA-Entwurf, QA-Pruefungen, Bestaetigung kritischer Befunde |
| Art. 10 | Data Governance | Pseudonyme und Trennung nach Patient im Trainings-Export; Dataset-Doku durch den, der trainiert |
| Art. 11 | Tech Doku | Architektur-Doku, Model Card, Tests |
| Art. 12 | Logs | Audit Log in PostgreSQL mit pruefbarer Hash-Kette |
| Art. 13 | Transparenz | Status, Modellname und Evidenz-Bilder eines KI-Ergebnisses in der UI |
| Art. 14 | Human Oversight | KI-Text als Vorschlag, Unterschrift durch den angemeldeten Benutzer |
| Art. 15 | Robustheit | Fehlgeschlagene KI-Jobs werden als solche angezeigt; Befundung geht ohne KI |
| Art. 72 | Monitoring | Drift-Snapshots; ein Runbook fuer Ausfaelle, aber kein Prozess fuer KI-Fehler |
| Annex IV | Technische Doku | `docs/de/compliance/annex-iv.md` (Entwurf) |

## Nachweis-Artefakte (Beispiele)

- Audit Log Export (CSV aus der Datenbank)
- QA-Ergebnisse (Tabelle `qa_results`)
- Modellnamen je KI-Job (Tabelle `inference_jobs`)
- Pen Test Report (gibt es noch nicht)
- Annex IV Doku (Entwurf)
