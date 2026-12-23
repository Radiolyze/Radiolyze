# Validierungs- & Benchmarking-Leitfaden

Anleitung zur Messung, Dokumentation und Berichterstattung der KI-System-Leistung in Ihrer Radiolyze-Deployment-Umgebung. Erforderlich für EU-KI-Verordnung Art. 9 und Art. 11-Compliance.

---

## Warum lokal validieren

Upstream-Benchmark-Ergebnisse wurden auf standardisierten, meist englischsprachigen Datensätzen gemessen. Ihre Deployment-Umgebung kann abweichen in:

- Scanner-Hersteller und -Modell (unterschiedliche Bildqualitätseigenschaften)
- Patientenpopulations-Demografie
- Berichtssprache (Deutsch, Französisch etc.)
- Institutionsspezifische Befundungskonventionen
- DICOM-Frame-Auswahl und Fensterungs-Einstellungen

**Lokale Validierung ist für den klinischen Einsatz nicht optional.** Sie liefert die Nachweise gemäß EU-KI-Verordnung Art. 9 (Risikomanagement) und Art. 11 (Technische Dokumentation). Radiolyze selbst ist nicht validiert, und es gibt keinen eingebauten Validierungslauf; die folgenden Schritte nutzen die API.

---

## Validierungsdaten-Anforderungen

| Anforderung | Richtlinie |
|---|---|
| Stichprobengröße | ≥ 100 Fälle pro Modalität (≥ 200 für Primärmodalität) |
| Goldstandard | Radiologisch erstellte Berichte (nicht KI-assistiert); idealerweise Doppelbefundung |
| Fallauswahl | Zufällige Stichprobe aus Routine-Warteschlange; Randfälle einbeziehen |
| Zeitraum | Prospektiv bevorzugt; retrospektiv akzeptabel wenn kein Selektionsbias |
| Datenteilung | Validierungsset muss von Trainings-/Fine-Tuning-Daten getrennt sein |
| Anonymisierung | DICOM-De-Identifizierung vor externer Verarbeitung anwenden |

---

## Schritt-für-Schritt-Validierungsprozess

### 1. Datensatz vorbereiten

Unterschriebene Berichte wählen, die ohne KI entstanden sind, und eine Serie pro Studie. Die Datenbank kennt die Modalität nicht; in Orthanc filtern.

```bash
# 200 zufällige unterschriebene Berichte eines Quartals, StudyInstanceUIDs
docker compose exec -T db psql -U app app -t -A -c \
  "SELECT study_id FROM reports r WHERE status = 'finalized'
     AND approved_at >= '2026-01-01' AND approved_at < '2026-04-01'
     AND NOT EXISTS (SELECT 1 FROM inference_jobs j WHERE j.report_id = r.id)
   ORDER BY random() LIMIT 200" > studien.txt
```

In jeder Zeile von `studien.txt` die SeriesInstanceUID ergänzen, durch ein Leerzeichen getrennt. Verlassen die Daten die klinische Umgebung, vorher Studien und Berichte anonymisieren. Orthanc kann eine Studie anonymisieren (`POST /studies/{id}/anonymize`); in Bilder eingebrannter Text bleibt.

### 2. Batch-Inferenz ausführen

```bash
API=http://localhost:8000/api/v1
curl -c cookies.txt -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"<passwort>"}' $API/auth/login

# CT/MR: die ganze Serie
while read -r STUDIE SERIE; do
  curl -s -b cookies.txt -H 'Content-Type: application/json' $API/inference/volume \
    -d "{\"study_id\":\"$STUDIE\",\"study_uid\":\"$STUDIE\",\"series_uid\":\"$SERIE\"}"
  sleep 1   # höchstens 100 Anfragen pro Minute
done < studien.txt
```

- **Keine `report_id` mitsenden.** Sonst kommt der Befund dieses Berichts in den Prompt, und das Modell sieht die Lösung.
- Für Einzelbilder wie Röntgen-Thorax `POST /api/v1/inference/queue` mit `image_refs` verwenden (`study_id`, `series_id`, `instance_id`, `frame_index` 1, `stack_index` 0, leere `wado_url`). Dort sind 10 Anfragen pro Minute erlaubt.
- Zu einer ruhigen Zeit ausführen: Die Jobs teilen sich Queue und GPU mit dem Alltag.

### 3. Ergebnisse exportieren

```bash
docker compose exec -T db psql -U app app -c "\copy (SELECT j.study_id, j.model_version, j.status, j.summary_text AS ai_text, r.findings_text, r.impression_text FROM inference_jobs j JOIN reports r ON r.study_id = j.study_id WHERE j.report_id IS NULL AND j.queued_at >= now() - interval '1 day') TO STDOUT WITH CSV HEADER" > validierung_ergebnisse.csv
```

Die Datei enthält Berichtstexte und ist wie Patientendaten zu behandeln.

### 4. NLP-Metriken berechnen

```python
import csv
import evaluate

with open("validierung_ergebnisse.csv", newline="") as f:
    faelle = [zeile for zeile in csv.DictReader(f) if zeile["status"] == "finished"]

references = [fall["impression_text"] for fall in faelle]
predictions = [fall["ai_text"] for fall in faelle]

# ROUGE-Scores (lexikalische Überschneidung)
rouge = evaluate.load("rouge")
ergebnisse = rouge.compute(predictions=predictions, references=references)
print("ROUGE-1:", ergebnisse["rouge1"])
print("ROUGE-L:", ergebnisse["rougeL"])

# BERTScore (semantische Ähnlichkeit)
bertscore = evaluate.load("bertscore")
bert = bertscore.compute(
    predictions=predictions,
    references=references,
    lang="de"  # für deutsche Berichte
)
print("BERTScore F1 (Mittel):", sum(bert["f1"]) / len(bert["f1"]))
```

### 5. Klinische Qualitätsbewertung

| Metrik | Messmethode |
|---|---|
| **Klinische Genauigkeitsrate** | Radiologen-Prüfung: War die Impression klinisch korrekt? (Ja/Nein/Teilweise) |
| **Kritischer-Befund-Erkennungsrate** | Von Studien mit kritischen Befunden: Wie viel % erkannte die KI? |
| **Falsch-Positiv-Rate** | Wie oft generierte KI nicht im Bild vorhandene Befunde? |
| **Seitenangaben-Fehlerrate** | Links/Rechts-Fehler pro 100 Berichte |
| **QA-Pass-Rate** | % der KI-Impressionen, die QA ohne Modifikation passierten |
| **Radiologen-Akzeptanzrate** | % der KI-Impressionen, die ohne Bearbeitung genehmigt wurden |

---

## NLP-Metriken-Referenz

| Metrik | Was gemessen wird | Guter Schwellwert |
|---|---|---|
| ROUGE-1 | Unigram Recall/Precision | > 0,40 |
| ROUGE-L | Longest Common Subsequence | > 0,35 |
| BERTScore F1 | Semantische Ähnlichkeit | > 0,85 |
| RadGraph F1 | Entitäts-Relations-Graph-Überschneidung | > 0,35 |

---

## Compliance-Verbindung

| Compliance-Anforderung | Validierungsnachweis |
|---|---|
| EU-KI-Verordnung Art. 9 (Risikomanagement) | Validierungsergebnisse quantifizieren Restrisiko R-02 |
| EU-KI-Verordnung Art. 11 (Technische Dokumentation) | Validierungsbericht = Annex IV § 7 (Leistungsmetriken & Validierung) |
| EU-KI-Verordnung Art. 72 (Post-Market-Monitoring) | Baseline-Metriken für Drift-Erkennung |
| ISO 14971 Risikomanagement | Klinische Genauigkeitsrate informiert Wahrscheinlichkeitsschätzungen in FMEA |

---

## Laufendes Monitoring

Die Seite `/monitoring` und `GET /api/v1/monitoring/drift` vergleichen die letzten Tage mit denen davor:

- `inference.failure_rate`: Anteil der fehlgeschlagenen KI-Jobs
- `qa.pass_rate`, `qa.quality_score_avg`: Ergebnis der QA-Prüfungen. Sie betrachten die Form eines Berichts, nicht ob er stimmt
- `inference.confidence_avg`: sagt nichts aus, weil vLLM keine Konfidenz liefert

Schwellwerte stehen unter [Observability](../operations/observability.md#drift-monitoring). Wie oft Radiologen einen KI-Text unverändert lassen, wird nicht gemessen. Es lässt sich aus `inference_jobs.summary_text` und dem unterschriebenen Text ableiten.

Die Validierung in festen Abständen und nach jeder Änderung an Modell oder Prompt wiederholen.

---

## Validierungsbericht — Mindestinhalt

1. **Getestetes System**: Modellversion, Inferenz-Konfiguration, vLLM-Version, Datum
2. **Datensatz**: Fallanzahl, Modalitätsaufschlüsselung, Zeitraum, Anonymisierungsmethode
3. **Methodik**: Goldstandard-Erstellung, Qualifikationen der Prüfer, Verblindungsansatz
4. **Ergebnisse**: NLP-Metriken-Tabelle + klinische Qualitätstabelle + Untergruppen-Analyse
5. **Vergleich mit Upstream-Benchmarks**: Wie lokale Ergebnisse im Vergleich zu MedGemma-Benchmarks liegen
6. **Einschränkungen**: Bekannte Lücken, ausgeschlossene Fälle, Populationsunterschiede
7. **Schlussfolgerung**: Für klinischen Einsatz akzeptabel? Bedingungen / Monitoring-Anforderungen?
8. **Freigabe**: Klinische Leitung + Compliance-Beauftragter + Datum

---

## Verwandte Seiten

- [MedGemma-Tiefeneinblick](medgemma.md) — Upstream-Benchmark-Details
- [Modell-Wechsel-Leitfaden](model-switching.md) — neues Modell nach Wechsel benchmarken
- [Risikomanagement](../compliance/risk-management.md) — wie Validierung in FMEA einfließt
- [Nachweise-Übersicht](../compliance/evidence-overview.md) — wo Validierungsergebnisse gespeichert werden
- [Observability](../operations/observability.md) — laufendes Monitoring-Setup
