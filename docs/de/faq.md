# Häufig gestellte Fragen (FAQ)

Fragen sind nach Nutzergruppe gegliedert:

- [Für Radiologen und Ärzte](#fur-radiologen-und-arzte)
- [Für Administratoren](#fur-administratoren)
- [Für Forscher und KI-Spezialisten](#fur-forscher-und-ki-spezialisten)
- [Für Compliance-Beauftragte](#fur-compliance-beauftragte)
- [Allgemein](#allgemein)

---

## Für Radiologen und Ärzte

**Brauche ich technische Kenntnisse für die Nutzung?**

Nein. Die tägliche Nutzung (Studien öffnen, Findings diktieren, KI-Vorschläge prüfen, Berichte freigeben) erfordert keine technischen Kenntnisse. Konfiguration und Deployment werden von Ihrem IT-Administrator übernommen.

---

**Wie starte ich die Befundung einer Studie?**

Klicken Sie in der linken Sidebar auf eine Studie aus der Arbeitsliste. Der DICOM-Viewer lädt die Bilder in der Mitte. Diktieren Sie den Befund im rechten Panel, oder klicken Sie „Bearbeiten“ und tippen Sie. Schreiben Sie die Beurteilung, oder klicken Sie „Generieren“ für einen KI-Entwurf und prüfen Sie ihn. Speichern, dann „Freigeben & Abschließen“ klicken.

Vollständige Anleitung: [Fast-Reporting-Workflow](workflows/fast-report.md)

---

**Der KI-Entwurf ist falsch. Was soll ich tun?**

Klicken Sie „Bearbeiten“ und korrigieren oder löschen Sie ihn. Der Entwurf ist nur ein Vorschlag und gehört erst zum Bericht, wenn Sie ihn speichern. Die KI ist ein Schreib-Assistent, keine diagnostische Autorität.

---

**Erstellt die KI die Diagnose für mich?**

Nein. Die KI macht einen Textvorschlag, und nur, wenn Sie ihn anfordern. Der Radiologe ist immer für den endgültigen Bericht verantwortlich, und der Freigabe-Schritt ist obligatorisch.

---

**Kann ich eigene Berichtsvorlagen verwenden?**

In der App noch nicht. Das Panel „Templates“ bietet drei eingebaute Listen von Überschriften, die „Anwenden“ an den Befund anhängt. Eigene Vorlagen lassen sich über die API speichern (`/api/v1/report-templates`), das Panel zeigt sie aber nicht an.

---

**Sprachdiktat erkennt mich nicht. Was tun?**

Prüfen Sie:
1. Mikrofon ist verbunden und Browser-Berechtigung wurde erteilt.
2. Das richtige Mikrofon ist in Ihrem Browser oder Betriebssystem ausgewählt.
3. Der ASR-Dienst läuft (`docker compose ps`): `medasr` mit dem GPU-Overlay oder `whisper-asr` mit dem Whisper-Overlay.
4. Die gesprochene Sprache ist unter Einstellungen → Audio & Diktat eingestellt.
5. Deutlich und in normaler Geschwindigkeit sprechen.

Der Text erscheint erst, wenn Sie die Aufnahme stoppen.

---

**Kann ich mit Voruntersuchungen vergleichen?**

Ja. Die linke Sidebar listet andere Studien mit derselben Patienten-ID auf. „Vergleich aktivieren“ über dem Bild öffnet eine davon neben der aktuellen Studie; beide scrollen zusammen.

---

## Für Administratoren

**Was sind die minimalen Hardware-Anforderungen?**

| Komponente | Minimum | Empfohlen (mit KI) |
|---|---|---|
| CPU | 4 Kerne | 8+ Kerne |
| RAM | 8 GB | 16–32 GB |
| GPU | Nicht erforderlich | NVIDIA, ≥16 GB VRAM |
| Speicher | 20 GB (Stack) | 100+ GB (DICOM-Archiv) |
| OS | Linux | Ubuntu 22.04 LTS |
| Docker | 24.x + Compose v2 | Aktuellste stabile Version |

---

**Braucht Radiolyze eine Internetverbindung?**

Nein — nach der Ersteinrichtung kann es vollständig air-gapped betrieben werden. Eine Internetverbindung wird bei der Einrichtung benötigt, um Docker-Images zu laden und ggf. MedGemma von Hugging Face herunterzuladen. Danach läuft alles lokal.

Siehe [Internetnutzungs-Strategie](operations/internet-usage.md).

---

**Wie aktiviere ich GPU-Beschleunigung?**

NVIDIA Container Toolkit installieren und das GPU Docker Compose Overlay verwenden:

```bash
sudo ./scripts/setup-nvidia-docker.sh
docker compose -f docker-compose.yml -f docker/compose/gpu.yml --profile gpu up --build
```

---

**Ist Radiolyze produktionsreif?**

Nein. Das Standard-Setup ist eine Referenzimplementierung für Evaluation und Entwicklung. Es ist **nicht für den klinischen Einsatz bestimmt**. Für einen produktionsähnlichen Betrieb nötig sind: HTTPS (`docker/compose/prod.yml` und ein Zertifikat), eigene Zugangsdaten und Benutzerkonten, Firewall, Backup/Recovery und Security-Hardening. Siehe [Administrations-Leitfaden](admin/index.md).

---

**Kann ich Radiolyze On-Premises betreiben?**

Ja. Die Architektur ist für On-Premises- oder Private-Cloud-Deployment ausgelegt. Alle Dienste laufen in Docker-Containern, auch die KI; externe Dienste werden im Betrieb nicht aufgerufen.

---

**Wie lade ich eigene DICOM-Studien?**

Studien an Orthanc senden via DICOM C-STORE (Port 4242), DICOMweb STOW-RS (Port 8042) oder per Drag & Drop im Orthanc Web-UI (`http://localhost:8042`).

Beide Ports hören nur auf dem Server selbst. Für andere Rechner mit `ORTHANC_DICOM_BIND` und `ORTHANC_HTTP_BIND` öffnen, siehe [Deployment-Leitfaden](admin/deployment.md).

---

**Wie erstelle ich Backups?**

Mit `scripts/backup.sh <Zielverzeichnis>`. Es sichert die Datenbank (Berichte, Audit-Events, Konten), das DICOM-Archiv, die Segmentierungen und die Konfiguration; `scripts/restore.sh` spielt sie zurück. Wiederherstellungen regelmäßig testen. Details: [Administrations-Leitfaden](admin/index.md#backup).

---

## Für Forscher und KI-Spezialisten

**Welches KI-Modell verwendet Radiolyze?**

Das Standard-KI-Modell ist [MedGemma 1.5 4B](https://huggingface.co/google/medgemma-1.5-4b-it) von Google — ein multimodales Modell, das mit medizinischen Bildern und Texten trainiert wurde. Es wird über [vLLM](https://github.com/vllm-project/vllm) mit einer OpenAI-kompatiblen API bereitgestellt.

---

**Kann ich MedGemma durch ein anderes Modell ersetzen?**

Ja. Der Inference-Client verwendet eine OpenAI-kompatible API. Ein Modell hinter einem anderen Endpoint dieser Art lässt sich nutzen, indem man `VLLM_BASE_URL`, `VLLM_MODEL_NAME` und `INFERENCE_MODEL_VERSION` für `backend` und `worker` ändert. `docker-compose.yml` setzt sie auf feste Werte, also dort oder in einem Overlay ändern, nicht in `.env`. Der Endpoint muss Bilder annehmen.

Siehe [Inferenz-Backend wechseln](research/index.md#inferenz-backend-wechseln).

---

**Wo finde ich Performance-Daten des Modells?**

Die [MedGemma Model Card](compliance/model-card-medgemma.md) nennt Googles Benchmark-Ergebnisse, Einschränkungen und Bias-Überlegungen. Radiolyze selbst wurde nicht gemessen.

---

**Wie sind Patientendaten während der KI-Inferenz geschützt?**

Bilder werden an den lokal laufenden vLLM-Dienst gesendet — keine externen API-Aufrufe. Mitgesendet werden Befundtext, Untersuchungsdatum und Serienbeschreibung. Name und Patienten-ID kommen nicht hinzu, aber was im Text steht oder in die Bilder eingebrannt ist, geht mit. Das Audit-Log speichert einen Hash der Eingabe und die ersten 240 Zeichen der Antwort, keine Bilddaten. Details: [Forscher-Leitfaden](research/index.md).

---

**Kann ich die Prompts anpassen?**

Ja, als Admin unter **Einstellungen → Prompt-Konfiguration**. Jeder gespeicherte Prompt wird eine neue Version in der Datenbank; die Änderung wirkt innerhalb von etwa 30 Sekunden. Die Texte in `backend/app/prompts.py` sind nur die Vorgaben für den ersten Start.

---

## Für Compliance-Beauftragte

**Wie erfüllt Radiolyze den EU AI Act?**

Das wurde nicht bewertet. Eine Konformitätsbewertung und eine rechtliche und klinische Bewertung sind Aufgabe des Herstellers oder Betreibers und haben nicht stattgefunden. Diese Funktionen sollen die Anforderungen an Hochrisiko-KI-Systeme unterstützen:

| Artikel | Anforderung | Umsetzung |
|---|---|---|
| Art. 9 | Risikomanagement | FMEA-Entwurf ([Risikomanagement](compliance/risk-management.md)), QA-Checks |
| Art. 10 | Data Governance | On-Prem DICOM (Orthanc), Pseudonyme und Trennung nach Patient im Trainings-Export |
| Art. 12 | Logging & Rückverfolgbarkeit | Audit-Log mit prüfbarer Hash-Kette |
| Art. 13 | Transparenz | Status, Modellname und Prompt-Version in der UI |
| Art. 14 | Human Oversight | KI-Text als Vorschlag, Unterschrift durch den angemeldeten Benutzer |
| Art. 15 | Robustheit | Fehlgeschlagene KI-Jobs werden als solche angezeigt; HTTPS mit `prod.yml` |
| Art. 72 | Post-Market-Monitoring | Drift-Snapshots und eine Seite dafür; keine Benachrichtigung |

Vollständiges Mapping: [EU AI Act Mapping](compliance/eu-ai-act-mapping.md)

---

**Wo sind die Audit-Logs gespeichert?**

Audit-Events werden in der PostgreSQL-Tabelle `audit_events` gespeichert. Jedes Event enthält Zeitstempel, Benutzer, Event-Typ, Berichts- und Studien-ID; KI-Events auch den Namen des Modells, einen Hash der Eingabedaten, die ersten 240 Zeichen der Antwort und meist die Dauer. Radiologen sehen auf der Seite **Verlauf** die Events zu Berichten und Studien, Admins alle.

---

**Können Audit-Logs exportiert werden?**

Ja, aus der Datenbank:

```bash
docker compose exec -T db psql -U app app \
  -c "\copy (SELECT * FROM audit_events ORDER BY seq) TO STDOUT WITH CSV HEADER" \
  > audit_export.csv
```

Das schreibt alle Audit-Events als CSV. Die Datei so ablegen, dass nur Admin- und Compliance-Rollen sie lesen können. Siehe [Audit Logging](compliance/audit-logging.md).

---

**Ist Radiolyze ein Medizinprodukt nach MDR?**

Nein. Radiolyze ist **kein zugelassenes Medizinprodukt** und **nicht für klinischen Einsatz oder diagnostische Zwecke** bestimmt.
Es wird **ausschließlich für Forschung und Lehre** bereitgestellt.

Siehe: [Disclaimer](legal/disclaimer.md)

---

**Welche technische Dokumentation steht für Regulatoren zur Verfügung?**

- [Annex IV Technische Dokumentation](compliance/annex-iv.md)
- [Model Card (MedGemma)](compliance/model-card-medgemma.md)
- [EU AI Act Mapping](compliance/eu-ai-act-mapping.md)
- [Audit-Logging-Implementierung](compliance/audit-logging.md)
- [Architektur-Übersicht](architecture/overview.md)

---

## Allgemein

**Welche Sprachen unterstützt die Dokumentation?**

Englisch und Deutsch. Sprach-Umschalter in der oberen Navigationsleiste verwenden.

---

**Wo melde ich Fehler oder schlage Features vor?**

Issue auf [GitHub](https://github.com/radiolyze/radiolyze/issues) öffnen. Siehe [Contributing-Richtlinien](development/contributing.md).

---

**Welche Lizenz hat Radiolyze?**

Proprietär — alle Rechte vorbehalten, laut README. Eine `LICENSE`-Datei enthält das Repository nicht.
