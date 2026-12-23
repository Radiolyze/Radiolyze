# Datenschutz & Privatsphäre (DSGVO / Art. 10)

Diese Seite beschreibt, wie Radiolyze personenbezogene Daten verarbeitet, und enthält Vorlagen für die Dokumentation nach DSGVO und EU-KI-Verordnung Artikel 10 (Daten-Governance-Anforderungen für Hochrisiko-KI-Systeme). Sie ist keine rechtliche Bewertung; eine solche hat nicht stattgefunden.

---

## Regulatorische Grundlage

| Regulierung | Anforderung |
|---|---|
| DSGVO Art. 5 | Datensparsamkeit, Zweckbindung, Speicherbegrenzung |
| DSGVO Art. 9 | Besondere Kategorien (Gesundheitsdaten) — explizite Rechtsgrundlage erforderlich |
| DSGVO Art. 30 | Verzeichnis der Verarbeitungstätigkeiten (Verantwortlichen-Pflicht) |
| DSGVO Art. 32 | Technische und organisatorische Maßnahmen (TOMs) |
| EU-KI-Verordnung Art. 10 | Daten-Governance für Trainings-, Validierungs- und Testdaten |

!!! warning "Betreiber-Verantwortung"
    Radiolyze ist ein Software-System. Die deployende Gesundheitsorganisation ist der **Verantwortliche** gemäß DSGVO. Dieses Dokument beschreibt die eingebauten Datenschutzkontrollen; der Betreiber muss die organisationsspezifischen Abschnitte (Rechtsgrundlage, DSB-Kontakt, Art.-30-Einträge) vor Inbetriebnahme vervollständigen. Derzeit ist das Projekt nur für Forschung und Lehre mit anonymisierten oder synthetischen Daten gedacht, siehe [Disclaimer](../legal/disclaimer.md).

---

## Kategorien verarbeiteter personenbezogener Daten

| Datenkategorie | DSGVO-Klassifikation | Wo verarbeitet | Aufbewahrung |
|---|---|---|---|
| DICOM-Bilddaten (radiologische Aufnahmen) | Besondere Kategorie (Gesundheit) Art. 9 | Orthanc PACS | Gemäß klinischer Richtlinie |
| Patientendemografie (Name, Geburtsdatum, Patienten-ID) | Personenbezogene + Gesundheitsdaten | Orthanc; die Patienten-ID auch in der Berichts-DB | Gemäß klinischer Richtlinie |
| Radiologische Berichte, frühere Fassungen und KI-Texte | Besondere Kategorie (Gesundheit) Art. 9 | PostgreSQL | Gemäß klinischer Richtlinie |
| Segmentierungen (Masken, 3D-Modelle, CT-Volumen) | Besondere Kategorie (Gesundheit) Art. 9 | Volume `seg-data` | Bis zur Löschung |
| Job-Daten und Bilder für KI-Jobs | Besondere Kategorie (Gesundheit) Art. 9 | Redis | Vorübergehend: Bilder 5 min, Ergebnisse 1 h, fehlgeschlagene Jobs 7 Tage (Standard) |
| Audit-Event-Metadaten | Personenbezogene Daten (actor_id, study_id, Auszüge aus KI-Texten) | PostgreSQL | Vom Betreiber festzulegen |
| ASR-Audio-Eingaben | Potenziell personenbezogen | Im Speicher, größere Dateien während der Anfrage in einer temporären Datei | Nicht aufbewahrt |
| Anwendungs-Logs, Traces von Anfragen | Können Benutzer-, Studien- und Patienten-IDs enthalten | Docker-Logs, Jaeger (im Speicher) | Gemäß Log-Aufbewahrungsrichtlinie |

Von den dauerhaft gespeicherten Daten löscht Radiolyze nichts von selbst.

---

## Rechtsgrundlage für die Verarbeitung

Gemäß DSGVO Art. 9(2) erfordert die Verarbeitung besonderer Gesundheitsdaten eine der folgenden Grundlagen:

- **Art. 9(2)(h)**: Verarbeitung für medizinische Diagnose, Behandlung oder Gesundheitsversorgung durch oder unter Verantwortung eines der Schweigepflicht unterliegenden Fachmanns
- **Art. 9(2)(j)**: Verarbeitung für wissenschaftliche Forschung (für Forschungsnutzung)

Die deployende Organisation muss die zutreffende Rechtsgrundlage im Art.-30-Verzeichnis dokumentieren.

---

## DSGVO Art. 30 — Verarbeitungsverzeichnis (Vorlage)

Diese Tabelle für Ihre Organisation ausfüllen:

| Feld | Wert |
|---|---|
| Verantwortlicher | *(Organisationsname)* |
| Kontakt Verantwortlicher | *(Name, Adresse, E-Mail)* |
| DSB-Kontakt | *(Name, E-Mail — falls DSB erforderlich)* |
| Verarbeitungszweck | KI-gestützte radiologische Befundung; klinische Workflow-Unterstützung |
| Rechtsgrundlage | Art. 9(2)(h) — Gesundheitsversorgung *(mit DSB bestätigen)* |
| Betroffene Personen | Patienten, deren radiologische Studien mit Radiolyze befundet werden |
| Datenkategorien | Radiologische Bilder; Berichte; Patientendemografie; Audit-Logs |
| Empfänger | Radiologen, QA-Personal, IT-Admins (intern); keine externe Datenübertragung |
| Drittlandübertragungen | Keine — On-Premises-Deployment; kein Cloud-Egress |
| Aufbewahrung | Klinische Daten: gemäß nationalem Krankenaktengesetz; Audit-Logs: gemäß Art. 12 |
| TOMs | Siehe Technische und Organisatorische Maßnahmen unten |

---

## Technische und Organisatorische Maßnahmen (TOMs)

### Technische Maßnahmen

| Maßnahme | Implementierung |
|---|---|
| Verschlüsselung bei Übertragung | TLS 1.2+ zum Browser mit `docker/compose/prod.yml`; nicht im Standard-Setup. Der Verkehr zwischen den Containern und DICOM (Port 4242) ist nicht verschlüsselt |
| Verschlüsselung im Ruhezustand | Durch Host-OS / Speicherschicht (Betreiber-Verantwortung) |
| Authentifizierung | JWT-basierte Sitzungsauth (Standard 8 h); neue Passwörter brauchen mindestens 12 Zeichen |
| Autorisierung | RBAC — Rollen Radiologe und Admin. Radiologen sehen alle Studien und Berichte; eine Einschränkung je Patient gibt es nicht |
| PHI in Logs | Regel des Projekts: keine Patientennamen, Geburtsdaten oder Berichtstexte in Logs. Technisch nicht erzwungen; Anfrage-Pfade können Studien- und Patienten-IDs enthalten |
| Audit-Trail | Audit-Events in PostgreSQL, durch eine Hash-Kette verbunden. Nachträgliche Änderungen sind erkennbar (`GET /api/v1/audit-log/verify`), nicht unmöglich |
| Netzwerk | Veröffentlichte Ports hören auf `127.0.0.1`, bis man sie öffnet; `prod.yml` veröffentlicht DB und Redis nicht |
| Rate Limiting | Grenzen für Logins, Uploads und Inferenz |

### Organisatorische Maßnahmen

| Maßnahme | Erforderliche Betreiber-Aktion |
|---|---|
| Datenschutzbeauftragter | DSB bestellen wenn erforderlich; Kontakt registrieren |
| Mitarbeiterschulung | Personal zu PHI-Handling und Radiolyze-Datenschutzkontrollen schulen |
| Zugangskontroll-Überprüfung | Periodische Überprüfung von Benutzerkonten und Rollenzuweisungen |
| Incident Response | DSGVO-Datenpanne-Meldeverfahren pflegen (72-Stunden-Meldung) |
| Auftragsverarbeitungsvertrag | AV-Vertrag mit Auftragsverarbeitern abschließen (Cloud-Backup, Monitoring) |
| Backup-Verschlüsselung | Alle Backups at-rest verschlüsseln; Zugang zu Backup-Medien kontrollieren |

---

## PHI-Handhabung in Radiolyze

### Was Radiolyze NICHT speichert

- Audio-Aufnahmen aus dem Diktat (nach der Transkription verworfen; nur ein Hash steht im Audit-Log)

### Was Radiolyze speichert

- DICOM-Dateien in Orthanc (Standard-DICOM — enthält Patientendemografie in Tags)
- Radiologische Berichte in PostgreSQL (Befund, Beurteilung, Nachträge, frühere Fassungen; mit patient_id und study_id)
- KI-Texte in PostgreSQL (Tabelle `inference_jobs`)
- Audit-Events in PostgreSQL (actor_id, study_id, input_hash und die ersten 240 Zeichen von KI-Texten, die wiedergeben können, was im Befund steht)
- Segmentierungen im Volume `seg-data`
- Backups aus `scripts/backup.sh` (enthalten all das)

### Input-Hashing

Audit-Events speichern SHA-256-Hashes von KI-Inputs anstatt der Rohdaten. Der Hash zeigt, ob zwei Eingaben gleich waren. Siehe `backend/app/utils/hashing.py`.

---

## DICOM-Anonymisierung

Für Forschungsnutzung, Trainingsdaten-Vorbereitung oder Export an Dritte müssen DICOM-Dateien vor Verlassen der klinischen Umgebung anonymisiert werden.

### Eingebaut: der Trainings-Export

`POST /api/v1/training/export` (Admins, Seite „Training-Export“) de-identifiziert, sofern `anonymize` nicht `false` ist:

- Studien-, Serien- und Instanz-IDs werden durch Token mit geheimem Schlüssel ersetzt (HMAC-SHA-256). Ohne `PSEUDONYM_KEY` bekommt jeder Export einen Zufallsschlüssel, den niemand behält; seine Token lassen sich weder den IDs noch einem anderen Export zuordnen. Mit `PSEUDONYM_KEY` bleiben die Token gleich, und wer den Schlüssel hat, kann sie zuordnen: Die Daten sind dann pseudonymisiert, nicht anonym.
- Freitext-Notizen werden weggelassen. Labels werden so exportiert, wie sie eingegeben wurden.
- **Die Pixel bleiben unverändert.** Ins Bild eingebrannte Namen sind weiterhin darin.
- Alle Bilder eines Patienten sind entweder Trainings- oder Validierungsdaten, nie beides.

Datensätze früherer Versionen nutzten eine öffentliche Formel und sind als identifizierbar zu behandeln.

DICOM-Dateien selbst de-identifiziert Radiolyze nicht. Empfohlene Werkzeuge:

| Werkzeug | Anwendungsfall |
|---|---|
| [Orthanc-Anonymisierung](https://book.orthanc-server.com/users/anonymization.html) | Anonymisierung via Orthanc REST API |
| `pydicom` + DICOM PS3.15 Anhang E | Skript-basierte Batch-Anonymisierung |
| CTP (Clinical Trials Processor) | Krankenhaus-grade DICOM-De-Identifizierung |

---

## Betroffenenrechte

| Recht | Mechanismus in Radiolyze |
|---|---|
| Auskunft | Berichts-Export (SR, PDF via API); DICOM-Export aus Orthanc; Audit-Events einer Studie via `GET /api/v1/audit-log?study_id=…` |
| Berichtigung | Entwürfe lassen sich bearbeiten. Ein unterschriebener Bericht wird durch einen Nachtrag korrigiert |
| Löschung | Keine Funktion in der App. Von Hand: Studie und abgelegtes SR in Orthanc, Zeilen in der Datenbank, Segmentierungen, Backups. Wer Audit-Events löscht, unterbricht die Hash-Kette, und die Prüfung meldet eine Lücke |
| Portabilität | DICOM-Export aus Orthanc; Berichts-Export via API |
| Einschränkung der Verarbeitung | Keine Funktion in der App |

!!! danger "Löschungsverfahren"
    Das Löschen von Patientendaten für Löschungsanträge muss mit der Rechts- und Klinikdokumentation-Abteilung koordiniert werden. Es können widersprechende Pflichten bestehen (Krankenakten-Aufbewahrungsgesetze).

---

## Datenpanne-Meldung

Relevante Szenarien für Radiolyze:

- PHI in Anwendungs-Logs gefunden (Log-Aggregator sofort prüfen)
- Unbefugter Zugriff auf PostgreSQL oder Orthanc
- Backup-Medien verloren oder gestohlen
- Ransomware auf dem Radiolyze-Server

In jedem Szenario: betroffene Systeme isolieren, Audit-Logs sichern, DSB sofort benachrichtigen.

---

## Verwandte Seiten

- [Security Hardening](../admin/security-hardening.md)
- [Audit Logging](audit-logging.md)
- [Risikomanagement](risk-management.md)
- [Nachweise-Übersicht](evidence-overview.md)
