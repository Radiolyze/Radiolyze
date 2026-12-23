# Risikomanagement (Art. 9)

EU-KI-Verordnung Artikel 9 erfordert ein dokumentiertes, iteratives Risikomanagement-System für den gesamten Lebenszyklus eines Hochrisiko-KI-Systems. Diese Seite ist ein Entwurf für Radiolyze mit einer FMEA-Tabelle. Klinische oder Risikomanagement-Experten haben ihn nicht geprüft, und die Restrisiken hat niemand akzeptiert.

---

## Regulatorische Grundlage

| Regulierung | Anforderung |
|---|---|
| EU-KI-Verordnung Art. 9 | Risikomanagementsystem: Identifikation, Analyse, Schätzung, Bewertung, Minderung |
| ISO 14971:2019 | Internationaler Standard für Risikomanagement bei Medizinprodukten |
| MDR 2017/745 | Post-Market-Surveillance- und Risikoanforderungen für Medizinprodukte |

Radiolyze wurde von niemandem nach der EU-KI-Verordnung oder der MDR eingestuft. Diese Seite nutzt die Anforderungen an **Hochrisiko-KI-Systeme** als Orientierung. Die Einstufung ist Sache des Herstellers oder Betreibers.

---

## Risikoschätzungs-Kriterien

**Schweregrad (S):**

| Stufe | Beschreibung |
|---|---|
| 1 — Vernachlässigbar | Kein Patienteneinfluss; geringfügige Unannehmlichkeit |
| 2 — Gering | Verzögerte Befundung; kein direkter Patientenschaden |
| 3 — Mäßig | Falscher Bericht erreicht Kliniker; könnte Behandlung beeinflussen |
| 4 — Schwerwiegend | Falsche Diagnose wird gehandelt; Patientenschaden möglich |
| 5 — Kritisch | Schwerer Patientenschaden oder Tod |

**Wahrscheinlichkeit (W):**

| Stufe | Beschreibung |
|---|---|
| 1 — Entfernt | < 1 von 10.000 Berichten |
| 2 — Unwahrscheinlich | 1 von 1.000–10.000 Berichten |
| 3 — Gelegentlich | 1 von 100–1.000 Berichten |
| 4 — Wahrscheinlich | 1 von 10–100 Berichten |
| 5 — Häufig | > 1 von 10 Berichten |

**Risiko-Prioritätszahl (RPZ) = S × W**

| RPZ | Erforderliche Maßnahme |
|---|---|
| 1–4 | Akzeptieren; überwachen |
| 5–9 | Mindern oder akzeptieren mit dokumentierter Begründung |
| 10–15 | Mindern; Wirksamkeit verifizieren |
| 16–25 | Nicht akzeptabel; vor Deployment reduzieren |

---

## FMEA-Tabelle

| ID | Fehlerart | Auswirkung | S | Ursache | W | RPZ | Minderung | Rest-S | Rest-W | Rest-RPZ |
|---|---|---|---|---|---|---|---|---|---|---|
| R-01 | KI-Impression enthält falsche Seitenangabe | Radiologe genehmigt falschen Befund | 4 | Modell-Halluzination; Bildausrichtungs-Metadaten-Fehler | 3 | 12 | Radiologe muss vor Freigabe prüfen. Eine automatische Prüfung der Seitenangaben gibt es nicht | offen | offen | neu bewerten |
| R-02 | KI-Impression übersieht kritischen Befund (z.B. Pneumothorax) | Befund fehlt im signierten Bericht | 5 | Modelleinschränkung; Niedrig-Konfidenz-Befund nicht angezeigt | 2 | 10 | Radiologe prüft Bilder unabhängig; KI-Output ist nur Unterstützung und entsteht nur auf Anforderung. Die Prüfung auf kritische Befunde liest den Berichtstext und findet nicht, was darin fehlt | 5 | 1 | 5 |
| R-03 | ASR transkribiert falsches Organ | Falsche Diktat-Transkription im Bericht | 3 | Akustische Ähnlichkeit; Hintergrundgeräusche | 3 | 9 | Diktierter Text ist ungespeichert, bis der Radiologe ihn speichert; bearbeitbar | 3 | 2 | 6 |
| R-04 | Falsche Voruntersuchung geladen | Vergleich mit unverwandter Studie | 3 | Falsche oder doppelt vergebene Patienten-ID im PACS | 2 | 6 | Angeboten werden nur Studien mit derselben Patienten-ID; der Benutzer wählt eine anhand von Beschreibung und Datum | 3 | 1 | 3 |
| R-05 | Bericht unter falschem Patienten-Datensatz gespeichert | Falscher Patient erhält Bericht | 5 | UI-Verwirrung; Sitzungswechsel | 1 | 5 | Patient steht in der linken Sidebar und im Freigabe-Dialog; Text, Diktat und KI-Ergebnisse bleiben bei dem Bericht, für den sie gestartet wurden | 5 | 1 | 5 |
| R-06 | PHI erscheint in Anwendungs-Logs | Datenpanne; DSGVO-Verletzung | 4 | Entwicklerfehler; Logging-Fehlkonfiguration | 2 | 8 | Regel des Projekts, Prüfung der Logs. Kein technischer Filter | 4 | 1 | 4 |
| R-07 | Audit-Log-Lücke (Events fehlen) | Unvollständige Rückverfolgbarkeit; Art.-12-Verletzung | 3 | Datenbankfehler; Worker-Absturz mitten im Job | 2 | 6 | Event und Änderung in einer Transaktion; fehlgeschlagene Jobs werden wiederholt und protokolliert; die Hash-Kette zeigt Lücken; DB-Backup | 3 | 1 | 3 |
| R-08 | Nutzer akzeptiert KI-Entwurf ohne Prüfung | Ungeprüfter Bericht signiert | 5 | Workflow-Druck; Übervertrauen in KI | 3 | 15 | Die KI schreibt nie von selbst in den Bericht; wer unterschreibt, muss die aktuelle Fassung geöffnet haben; der Freigabe-Dialog zeigt den Text; Schulung | 5 | 2 | 10 |
| R-09 | System während dringender Befundung nicht verfügbar | Verzögerte Diagnose | 3 | Docker-Service-Absturz; Infrastrukturausfall | 2 | 6 | Mit `prod.yml` starten Dienste von selbst neu; Health-Checks; Runbook | 3 | 1 | 3 |
| R-10 | Modell-Update ändert Output-Charakteristika | Unerwarteter Berichtsstil oder Genauigkeitsänderung | 3 | Unkontrollierter Modellversionswechsel | 2 | 6 | Modellname in der Compose-Datei festgelegt, konfigurierter Name je Job gespeichert. Die Modell-Revision ist weder fixiert noch gespeichert; gestufter Rollout ist Sache des Betreibers | 3 | 1 | 3 |

!!! note "Tabelle vervollständigen"
    Die obigen Werte sind Richtwerte für die Referenzimplementierung. Deployende Organisationen müssen eine formale FMEA mit klinischem Input von Radiologen und Risikomanagement-Experten durchführen.

---

## Restrisiko

Die höchste bisher bewertete Rest-RPZ ist **10** (R-08: Nutzer akzeptiert KI-Entwurf ohne Prüfung). R-01 ist neu zu bewerten: Die Tabelle rechnete mit einer Prüfung der Seitenangaben, die es nicht gibt.

**Argumente für eine Akzeptanz von R-08**, über die Hersteller oder Betreiber entscheiden: (1) der Freigabe-Dialog zeigt den Text und verlangt eine Bestätigung, (2) wer unterschreibt, muss die aktuelle Fassung geöffnet haben, und (3) die KI macht nur Vorschläge. Dass der Text gelesen wurde, beweist das nicht.

---

## Mitigationsmaßnahmen

### M-1: Pflicht-Menschliche-Freigabe

Die KI schlägt nur Text vor. Finalisiert wird ein Bericht, wenn der angemeldete Radiologe oder Admin den Freigabe-Dialog mit „Freigeben & Abschließen“ bestätigt — es gibt keinen Auto-Signatur-Pfad. Das Backend lehnt die Unterschrift ab, wenn der Benutzer die aktuelle Fassung nicht geöffnet hat, eine QA-Prüfung fehlschlägt oder ein kritischer Befund nicht bestätigt ist. Danach lässt sich der Text nicht mehr ändern, nur durch unterschriebene Nachträge ergänzen.

Umsetzung: `src/components/Forms/ApprovalDialog.tsx`, `backend/app/services/report_service.py`

### M-2: QA-Engine

Regelbasierte QA-Prüfungen laufen bei der Freigabe auf dem gespeicherten Text. Eingebaute Prüfungen:

- Befund oder Beurteilung fehlt (Fehler, blockiert die Unterschrift)
- Befund kürzer als 50 Zeichen (Warnung)
- Befund enthält „Rundherd“: Erinnerung an die Fleischner-Kriterien (Warnung)

Eigene Regeln für Schlüsselwörter, Länge und Muster werden zusätzlich geprüft. Seitenangaben und Inhalt werden nicht geprüft. Warnungen blockieren die Unterschrift nicht, und Benutzer können die Liste in den Einstellungen ausblenden.

Unabhängig davon müssen kritische Befunde, die der Text nennt, vor der Unterschrift bestätigt werden. Benachrichtigt wird niemand.

Umsetzung: `backend/app/mock_logic.py`, `backend/app/services/qa_service.py`, `backend/app/critical_findings.py`

### M-3: Audit-Trail

Inferenz-, Bearbeitungs- und Freigabe-Events werden in `audit_events` mit Benutzer und Zeitstempel geschrieben, KI-Events auch mit Modellname und Input-Hash. Eine Hash-Kette macht nachträgliche Änderungen erkennbar.

Umsetzung: `backend/app/audit.py`

### M-4: UI-Transparenz

Nach einem KI-Lauf zeigt der Bereich **KI-Analyse** den konfigurierten Modellnamen, den Status, den Text der KI neben dem Berichtstext und bei Demo-Text eine Warnung. Welcher Teil des Berichtstexts von der KI stammt, kennzeichnet die UI nicht.

### M-5: Keine PHI in Logs

Eine Regel für Mitwirkende: keine Patientennamen, Geburtsdaten oder Berichtstexte in Anwendungs-Logs. Die Logs werden nicht gefiltert, und Anfrage-Pfade können Studien- und Patienten-IDs enthalten.

---

## Periodische Überprüfung

| Überprüfungsauslöser | Maßnahme |
|---|---|
| Modellversionsänderung | R-02, R-10 neu bewerten; FMEA aktualisieren |
| Neue QA-Regel hinzugefügt oder entfernt | Betroffene Risiken neu bewerten |
| Vorfall oder Beinaheunfall | Zu FMEA hinzufügen; RPZ anpassen; zusätzliche Mitigation implementieren |
| Jährliche Überprüfung | Vollständige FMEA-Neubewertung mit klinischem Input |

---

## Verwandte Seiten

- [Compliance-Checkliste](checklist.md)
- [Nachweise-Übersicht](evidence-overview.md)
- [Annex IV Technische Dokumentation](annex-iv.md)
- [Audit Logging](audit-logging.md)
