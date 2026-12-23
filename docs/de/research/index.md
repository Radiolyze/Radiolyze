# Leitfaden für Forscher und KI-Spezialisten

Dieser Abschnitt behandelt das KI-Subsystem von Radiolyze: das MedGemma-Modell, die Inferenz-Pipeline,
den Austausch des KI-Backends und die Validierung von Outputs.

---

## KI-System-Übersicht

Radiolyze verwendet eine **multimodale KI-Pipeline**, um radiologische Befundsentwürfe aus DICOM-Bildern zu generieren:

```
Gerenderte Frames oder Schichten
        │
        ▼
  Inference-Client          backend/app/inference_clients/
  (OpenAI-kompatibel)
        │
        ▼
    vLLM-Server             GPU-Docker-Container
  + MedGemma-Modell         google/medgemma-1.5-4b-it
        │
        ▼
  Vorgeschlagener Text      JSON-Antwort mit Verweisen auf die Bilder
```

**Wichtige Eigenschaften:**
- Der Inferenz-Endpoint ist **OpenAI-API-kompatibel** (`/v1/chat/completions`)
- Bilder werden als Links auf von Orthanc gerenderte Frames gesendet oder als Base64 eingebettet
- Anzahl der Frames konfigurierbar: `VITE_INFERENCE_MAX_FRAMES_CURRENT` (Standard: 16)
- Admins können die Prompts auf der Einstellungsseite ändern

---

## MedGemma-Modell

### Was es ist

[MedGemma](https://huggingface.co/google/medgemma) ist ein multimodales Sprachmodell von Google,
das auf medizinischen Bilddaten feinabgestimmt wurde. Es empfängt Bilder und Textanweisungen
und erzeugt strukturierten medizinischen Text.

### Fähigkeiten

- Befunde aus Röntgen-Thorax, CT und MR beschreiben
- Eine Beurteilung aus Befundtext und Bildern entwerfen
- Das im Prompt festgelegte Ausgabeformat einhalten

### Einschränkungen und bekannte Probleme

!!! warning "Klinische Validierung erforderlich"
    MedGemma ist ein Forschungsmodell. Seine Ausgaben wurden **nicht klinisch validiert** für die
    spezifische Patientenpopulation, Bildqualität und Anwendungsfälle Ihrer Einrichtung.
    KI-Outputs dürfen nicht ohne Radiologen-Prüfung verwendet werden.

| Einschränkung | Details |
|---|---|
| Halluzinationen | Das Modell kann plausibel klingende, aber falsche Findings generieren |
| Bildqualitäts-Sensitivität | Schlechte oder nicht-standardisierte Aufnahmen reduzieren die Genauigkeit |
| Modalitäts-Abdeckung | Beste Performance bei Röntgen-Thorax; CT/MR variiert je nach Sequenz |
| Sprache | Die Prompts sind englisch und verlangen die Sprache des Befundtexts; ohne Befundtext ist die Sprache nicht festgelegt |
| Seltene Befunde | Ungewöhnliche Pathologien können übersehen oder falsch charakterisiert werden |
| Keine Anamnese | Das Modell hat keinen Zugang zu klinischem Kontext außer Bildern und Prompt |

### Bias-Überlegungen

- Demographische Merkmale der Trainingsdaten können von Ihrer Patientenpopulation abweichen
- Performance kann je nach Patientenalter, Geschlecht und Körperbau variieren
- Lokale klinische Validierung ist vor klinischem Deployment unerlässlich

Vollständige Model Card: [MedGemma Model Card](../compliance/model-card-medgemma.md)

---

## Inferenz-Backend wechseln

Der Inference-Client verwendet eine **OpenAI-kompatible REST-API**. Welches Modell läuft und wo das Backend es findet, steht in den Compose-Dateien, nicht in `.env`. So wird es geändert: [Modell-Wechsel](model-switching.md).

```bash
curl http://localhost:8002/v1/models
```

zeigt das laufende Modell. Auch der authentifizierte Health-Check `GET /api/v1/health/detailed` und die Seite `/dashboard` melden den Zustand des Inferenzdienstes.

---

## Prompts anpassen

| Prompt | Zweck |
|---|---|
| `system` | Rolle und allgemeine Regeln, bei jedem Aufruf |
| `summary` | Beide KI-Buttons der App |
| `impression` | `POST /api/v1/reports/generate-impression` |
| `comparison` | `POST /api/v1/inference/comparison` |

Admins ändern sie auf der Einstellungsseite; die Änderung gilt innerhalb von 30 Sekunden und wird versioniert. Die Defaults stehen in `backend/app/prompts.py`. Details: [Prompting](../development/prompting.md).

---

## Datenfluss für Datenschutz-Analyse

```
Browser (React)
  │  HTTP POST /api/v1/inference/queue
  │  Befundtext, Links auf die Frames, Angaben zu Studie und Serie
  ▼
FastAPI Backend
  │  Job mit diesen Daten in Redis (RQ) einreihen
  ▼
RQ Worker
  │  Prompt + Links an vLLM senden (internes Docker-Netzwerk)
  │  Ergebnis in inference_jobs und audit_events festhalten
  ▼
vLLM / MedGemma
  │  Gerenderte Frames bei Orthanc abrufen, lokal antworten
  ▼
Backend → Browser: vorgeschlagener Text
```

**PHI-Behandlung:**
- Die Pixel gehen nur an vLLM und bei Volumen an den Segmenter. In Bilder eingebrannter Text geht mit
- Name, Geburtsdatum und Patienten-ID gehören nicht zur Anfrage. Der Befundtext schon, mit allem, was darin steht; ebenso Study- und Series-UIDs, Studiendaten und Serienbeschreibungen
- Redis hält wartende Jobs mit diesem Inhalt, `inference_jobs` das Ergebnis
- Das Audit-Log enthält die UIDs, einen Hash der Eingabe und die ersten 240 Zeichen des Ergebnisses, keine Bilder
- Keine Daten verlassen das Docker-Netzwerk während der Inferenz, solange `VLLM_BASE_URL` auf den Dienst darin zeigt

---

## Validierung & Benchmarking

Zur Validierung der Modell-Performance für Ihren Anwendungsfall:

1. **Referenz-Datensatz erstellen** — Studien mit bekannten Ground-Truth-Befunden (anonymisiert).
2. **Inferenz ausführen** — über die API, siehe [Validierungsleitfaden](validation.md).
3. **Outputs vergleichen** — NLP-Metriken (BLEU, ROUGE, BERTScore) oder klinische Bewertung.
4. **Ergebnisse protokollieren** — Ergebnisse und Audit-Events sind in PostgreSQL für die Analyse gespeichert.

Audit-Daten exportieren:

```bash
docker compose exec -T db psql -U app app \
  -c "\copy (SELECT * FROM audit_events ORDER BY seq) TO STDOUT WITH CSV HEADER" \
  > audit_export.csv
```

---

## Zu KI-Verbesserungen beitragen

Um Prompt-Verbesserungen, Modell-Evaluierungen oder neue Inferenz-Backends beizutragen:

1. [Contributing-Richtlinien](../development/contributing.md) lesen.
2. GitHub-Issue eröffnen mit Beschreibung der vorgeschlagenen Änderung.
3. Für Prompt-Änderungen: `backend/app/prompts.py` bearbeiten und Vorher/Nachher-Beispiele im PR einschließen.
4. Für einen Server mit einer anderen API als der von OpenAI: Alle Aufrufe laufen durch `backend/app/vllm_client.py`.
