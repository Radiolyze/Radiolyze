# Compliance-Checkliste

Mit dieser Checkliste lässt sich verfolgen, was vor einem Einsatz außerhalb von Forschung und Lehre noch fehlt. Jeder Punkt verweist auf die relevante Dokumentation mit Nachweisvorlagen und Anleitungen.

!!! warning "Keine Bewertung"
    Ein Haken bedeutet, dass der Code die Funktion oder das Repository das Dokument enthält. Er bedeutet nicht, dass eine rechtliche Anforderung erfüllt ist. Eine Konformitätsbewertung und eine rechtliche und klinische Bewertung haben nicht stattgefunden; sie sind Aufgabe des Herstellers oder Betreibers. Siehe [Disclaimer](../legal/disclaimer.md).

!!! tip "Verwendung"
    Diese Checkliste gemeinsam mit Compliance-Beauftragtem, Datenschutzbeauftragtem und klinischer Leitung durcharbeiten. Abgehakte Punkte sind im Repository vorhanden. Offene Punkte erfordern Betreiber-Maßnahmen vor dem Produktiveinsatz.

---

## EU-KI-Verordnung (Anforderungen an Hochrisiko-KI-Systeme)

### Art. 9 — Risikomanagement

- [x] **Entwurf zum Risikomanagement vorhanden** — siehe [Risikomanagement](risk-management.md)
- [ ] **Formale FMEA mit klinischem Input abgeschlossen** — FMEA-Tabelle in [Risikomanagement](risk-management.md) verwenden; Werte benötigen klinische Validierung  
  *Maßnahme: Radiologieleitung und Risikomanagement-Experten einbeziehen und Freigabe einholen.*
- [ ] **Mitigationsmaßnahmen vollständig** — Freigabe-Dialog, QA-Prüfungen, Bestätigung kritischer Befunde und Audit-Log gibt es; eine Prüfung der Seitenangaben gibt es nicht  
  *Maßnahme: Mitigationen in [Risikomanagement](risk-management.md) mit dem eigenen Einsatz abgleichen.*
- [ ] **Restrisiko formal akzeptiert** — Akzeptanz mit Unterschriften von Ärztlichem Direktor und Compliance-Beauftragtem dokumentieren  
  *Maßnahme: risk-management.md § Restrisiko ausdrucken; Unterschriften einholen.*
- [ ] **Risikoüberprüfungs-Zeitplan festgelegt** — mindestens: bei Modell-Update, bei Vorfall, jährlich  
  *Maßnahme: In Betriebskalender eintragen.*

### Art. 10 — Daten-Governance

- [ ] **Keine PHI in Anwendungs-Logs** — eine Regel des Projekts, die Logs werden nicht gefiltert; Anfrage-Pfade darin können Studien- und Patienten-IDs enthalten  
  *Maßnahme: Logs prüfen, siehe [Security Hardening](../admin/security-hardening.md).*
- [x] **Audit-Events enthalten einen Hash der Eingabe** — SHA-256 von Befundtext / Audio. Von der KI-Ausgabe wird ein Auszug von bis zu 240 Zeichen gespeichert (siehe [Audit Logging](audit-logging.md))
- [ ] **DSGVO Art.-30-Verarbeitungsverzeichnis ausgefüllt** — Vorlage in [Datenschutz](datenschutz.md) verwenden  
  *Maßnahme: Organisationsspezifische Felder ausfüllen (Verantwortlicher, DSB, Rechtsgrundlage, Aufbewahrungsfristen).*
- [ ] **Rechtsgrundlage für Verarbeitung von Gesundheitsdaten bestätigt** — Art. 9(2)(h) oder 9(2)(j) je nach Anwendungsfall  
  *Maßnahme: Mit DSB bestätigen und im Art.-30-Verzeichnis dokumentieren.*
- [ ] **DICOM-Anonymisierungsverfahren dokumentiert** — erforderlich wenn Daten für Forschung/Training genutzt werden  
  *Maßnahme: Siehe [Datenschutz § Anonymisierung](datenschutz.md#dicom-anonymisierung).*
- [ ] **Auftragsverarbeitungsverträge abgeschlossen** — für externe Auftragsverarbeiter (Cloud-Backup, Monitoring)  
  *Maßnahme: Rechtliche Prüfung externer Datenverarbeiter.*

### Art. 11 — Technische Dokumentation

- [x] **Annex-IV-Entwurf vorhanden** — siehe [Annex IV](annex-iv.md); mit TBD markierte Angaben sind offen
- [x] **Architektur dokumentiert** — siehe [Architektur-Übersicht](../architecture/overview.md)
- [x] **Datenfluss dokumentiert** — siehe [Datenfluss](../architecture/data-flow.md)
- [x] **MedGemma-Modellkarte** — siehe [Model Card – MedGemma](model-card-medgemma.md)
- [ ] **Standortspezifische Validierungsergebnisse dokumentiert** — erforderlich vor klinischem Einsatz  
  *Maßnahme: Validierungsstudie mit lokalen Daten durchführen; im [Validierungsleitfaden](../research/validation.md) dokumentieren.*
- [ ] **Offene Punkte aus Annex IV § 15 gelöst** — FMEA, Art.-30-Verzeichnis, Monitoring-Dashboard, Kontenprüfung  
  *Maßnahme: Annex IV § 15 prüfen; Verantwortliche und Fristen zuweisen.*

### Art. 12 — Automatische Logs (Audit-Trail)

- [x] **Audit-Logger aktiv** — die in [Audit Logging](audit-logging.md) genannten Logging-Punkte; Änderungen an Templates und Leitlinien werden nicht protokolliert
- [x] **Audit-Events in PostgreSQL gespeichert** — event_type, actor_id, study_id, report_id, timestamp; KI-, QA- und ASR-Events auch mit model_version und input_hash
- [x] **Nachträgliche Änderungen am Log sind erkennbar** — eine Hash-Kette verbindet die Events, `GET /api/v1/audit-log/verify` prüft sie (nur Admins, `backend/app/audit.py`). Änderungen in der Datenbank verhindert sie nicht
- [ ] **Audit-Log-Aufbewahrung konfiguriert** — mindestens: Lebensdauer des KI-Systems  
  *Maßnahme: Aufbewahrungsrichtlinie festlegen; Backup konfigurieren (siehe [Backup & Recovery](../admin/backup-recovery.md)).*
- [ ] **Audit-Log-Zugriff eingeschränkt** — nur Admin- und Compliance-Rollen  
  *Maßnahme: Radiologen können unter `/api/v1/audit-log` Events zu Berichten und Studien lesen, Admins alle. Entscheiden, ob das passt; siehe [Security Hardening](../admin/security-hardening.md), Schritt 8.*
- [ ] **Audit-Export getestet** — der Export aus der Datenbank ist vollständig  
  *Maßnahme: Siehe [Nachweise-Übersicht § Art. 12](evidence-overview.md) für Export-Befehle.*

### Art. 13 — Transparenz

- [x] **KI-Status in UI angezeigt** — Status, konfigurierter Modellname und Prompt-Version im Bereich **KI-Analyse** (`src/components/RightPanel/ImpressionPanel.tsx`)
- [ ] **KI-Hinweis für Nutzer angezeigt** — die Befundungsansicht hat ein Badge **KI-Entwurf** und eine Warnung bei Demo-Text, aber keinen allgemeinen Hinweis auf die Grenzen der KI  
  *Maßnahme: Nutzer bei der Einarbeitung informieren.*
- [x] **Benutzer-Dokumentation erklärt KI-Fähigkeiten und -Einschränkungen** — siehe [KI-Leitfaden](../doctors/ki-grundlagen.md)
- [ ] **Patienten-seitiger Transparenzhinweis** — erforderlich wenn Patienten direkt mit dem System interagieren  
  *Maßnahme: Mit Rechtsabteilung klären ob Patienten-seitiger Hinweis erforderlich.*

### Art. 14 — Menschliche Aufsicht

- [x] **Jeden Bericht unterschreibt ein Mensch** — der angemeldete Radiologe oder Admin, der die aktuelle Fassung geöffnet haben muss; kein Auto-Signatur-Pfad (`backend/app/services/report_service.py`)
- [x] **KI-Text ist nur ein Vorschlag** — er füllt leere Felder als ungespeicherter Text und ist bis zur Unterschrift bearbeitbar
- [x] **Kritische Befunde müssen vor der Unterschrift bestätigt werden** — das System benachrichtigt niemanden; die zuweisende Stelle zu informieren bleibt Aufgabe des Radiologen
- [x] **Fallback bei KI-Ausfall** — System bleibt nutzbar wenn KI-Inferenz scheitert (manuelle Diktat-/Tipp-Eingabe möglich)
- [x] **QA-Prüfung bei der Freigabe** — läuft auf dem gespeicherten Text; eine fehlgeschlagene Prüfung verhindert die Unterschrift, eine Warnung nicht
- [ ] **Personal zu Menschliche-Aufsicht-Anforderungen geschult** — Radiologen müssen verstehen, dass sie für jeden signierten Bericht verantwortlich sind  
  *Maßnahme: In Einarbeitung einbeziehen; [KI-Leitfaden § Verantwortung](../doctors/ki-grundlagen.md) referenzieren.*

### Art. 15 — Robustheit & Cybersicherheit

- [ ] **TLS für alle Endpunkte aktiviert** — erforderlich für Produktion  
  *Maßnahme: `docker/compose/prod.yml` mit einem Zertifikat verwenden, siehe [Deployment § Produktion](../admin/deployment.md#produktion).*
- [ ] **Standard-Anmeldedaten geändert** — Orthanc, PostgreSQL, JWT-Secret  
  *Maßnahme: Siehe [Security Hardening § Standard-Anmeldedaten ändern](../admin/security-hardening.md).*
- [x] **Rate Limiting konfiguriert** — Logins, Diktat-Uploads, KI-Jobs und Segmentierungen haben eigene Grenzen, alles andere eine gemeinsame (`backend/app/main.py`)
- [x] **Veröffentlichte Ports standardmäßig geschlossen** — jeder Port hört auf `127.0.0.1`, bis er mit einer `*_BIND`-Variable geöffnet wird; `prod.yml` veröffentlicht DB und Redis gar nicht  
  *Wer Orthanc für Modalitäten öffnet, muss den Zugriff darauf einschränken.*
- [ ] **Penetrationstest abgeschlossen** — empfohlen vor Produktiveinsatz  
  *Maßnahme: Qualifizierten Sicherheitsdienstleister beauftragen.*
- [ ] **Abhängigkeits-Schwachstellen-Scan ausgewertet** — `pip-audit` und `npm audit` (hoch und kritisch) blockieren die CI; eine Ausnahme ist in `.github/workflows/ci.yml` dokumentiert  
  *Maßnahme: Siehe [Nachweise-Übersicht § Art. 15](evidence-overview.md) für Befehle.*
- [ ] **Security-Hardening-Checkliste abgeschlossen** — siehe [Security Hardening](../admin/security-hardening.md)

### Art. 72 — Post-Market-Monitoring

- [x] **Drift-Monitoring vorhanden** — `/api/v1/monitoring/drift` und die Seite `/monitoring` zeigen QA-Pass-Rate, Inferenz-Fehlerrate und Konfidenz
- [ ] **Alarmierung konfiguriert** — Drift-Warnungen werden nur gespeichert und angezeigt, es wird niemand benachrichtigt  
  *Maßnahme: Siehe [Observability](../operations/observability.md); Alarm-Schwellwerte setzen.*
- [ ] **Incident-Response-Verfahren etabliert** — formaler Prozess für KI-Fehler oder Sicherheitsereignisse  
  *Maßnahme: [Runbook § Incident Response](../operations/runbook.md) für Ihre Organisation anpassen.*
- [ ] **Post-Market-Monitoring-Zeitplan festgelegt** — mindestens: vierteljährliche Überprüfung der Drift-Metriken; jährliche Vollüberprüfung  
  *Maßnahme: In Betriebskalender eintragen.*

---

## Security Baselines

- [ ] **TLS für alle Endpunkte** — siehe [Security Hardening](../admin/security-hardening.md)
- [ ] **Starke Authentifizierung konfiguriert** — JWT-Secret ≥ 32 Bytes; Sitzungsablauf gesetzt
- [ ] **Rollen zugewiesen** — es gibt `radiologist` und `admin`; eine QA-Rolle gibt es nicht
- [ ] **Rate Limiting aktiv und getestet**
- [ ] **Logs auf PHI geprüft**
- [x] **Security-Hardening-Leitfaden vorhanden** — siehe [Security Hardening](../admin/security-hardening.md)
- [ ] **Backup-Verfahren getestet** — Wiederherstellung aus Backup auf Testinstanz verifiziert  
  *Maßnahme: Siehe [Backup & Recovery](../admin/backup-recovery.md) § Verifizierungsplan.*
- [ ] **Zugriff auf Backup-Dateien eingeschränkt** — Backup-Verzeichnis nur für root / Backup-Service-Account

---

## Mindestanforderungen vor Inbetriebnahme

Diese Punkte sind das Minimum, bevor Patientendaten verarbeitet werden. Sie ersetzen weder eine Konformitätsbewertung noch eine klinische Bewertung:

1. ✅ Freigabe-Dialog (menschliche Aufsicht)
2. 🔲 Standard-Anmeldedaten geändert (Orthanc, PostgreSQL, JWT)
3. 🔲 TLS aktiviert
4. 🔲 Audit-Log-Aufbewahrung konfiguriert und getestet
5. 🔲 DSGVO Art.-30-Verzeichnis ausgefüllt
6. 🔲 Rechtsgrundlage für Gesundheitsdaten-Verarbeitung bestätigt
7. 🔲 Radiologisches Personal zu KI-Verantwortlichkeiten geschult
8. 🔲 Backup-Verfahren verifiziert

---

## Verwandte Seiten

- [Nachweise-Übersicht](evidence-overview.md) — alle Artefakte mit Export-Befehlen
- [Risikomanagement](risk-management.md) — FMEA und Mitigationsmaßnahmen
- [Datenschutz](datenschutz.md) — DSGVO-Compliance
- [Annex IV](annex-iv.md) — vollständige Technische Dokumentationsvorlage
- [Audit Logging](audit-logging.md) — Audit-Event-Schema und Export
- [Security Hardening](../admin/security-hardening.md) — Produktions-Sicherheitsschritte
