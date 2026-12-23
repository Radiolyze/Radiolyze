# Model Card – MedGemma (via vLLM)

**Erstellt:** 2026-04-25, gegen Googles Model Card und den Code geprueft: 2026-12-23  
**Bezug:** EU AI Act Annex IV § 6 / § 11

---

## 1. Modell-Identifikation

| Feld | Wert |
|------|------|
| Modell-Familie | MedGemma (Google) |
| Standardmodell | `google/medgemma-1.5-4b-it`, festgelegt im Kommando von `vllm-medgemma` in `docker-compose.yml`, bereitgestellt unter dem Namen `medgemma-radiology` |
| Modalitaet | Multimodal: Text + Bild (Radiologie-JPEG/PNG) |
| Serving-Framework | vLLM (OpenAI-kompatibler Chat-Completions-Endpunkt) |
| Einsatzmodus | Textvorschlaege fuer Berichte, Lokalisierung auf Roentgen-Thorax |

---

## 2. Intended Use

### 2.1 Vorgesehene Verwendung

Nur fuer Forschung und Lehre, siehe [Disclaimer](../legal/disclaimer.md):

- Textvorschlaege fuer Berichte aus Befundtext + DICOM-Bildern.
- Bounding-Box-Lokalisierung auffaelliger Regionen auf einzelnen Roentgen-Thorax-Aufnahmen (CR/DX; andere Modalitaeten werden abgelehnt).
- Assistenz bei der Berichterstellung – **kein autonomer Diagnose-Ersatz**.

### 2.2 Nicht vorgesehene Verwendung (Out-of-scope)

- Autonome Befundentscheidungen ohne Arzt-Freigabe.
- Einsatz ausserhalb der radiologischen Bildgebung (Histologie, Endoskopie, etc.).
- Primaere Diagnose bei Notfaellen ohne parallele klinische Bewertung.
- Paediatrische oder schwangerschaftsbezogene Befundung ohne spezifische Validierung.

Google erklaert, dass die Ausgaben nicht dafuer gedacht sind, Diagnosen oder Behandlungsentscheidungen direkt zu stuetzen, und dass das Modell fuer den konkreten Einsatz validiert werden muss.

---

## 3. Trainingsdaten (Upstream)

MedGemma ist ein von Google veroeffentlichtes Modell. Radiolyze
betreibt **kein eigenes Vortraining**. Die nachfolgenden Informationen fassen
Googles Model Card zu MedGemma 1.5 zusammen.

| Kategorie | Details |
|-----------|---------|
| Architektur | Gemma 3 (Transformer Decoder) + SigLIP Vision Encoder |
| Basis-Vortraining | Grosser Korpus aus Text und Code (Gemma 3) |
| Medizinisches Training | De-identifizierte medizinische Daten: Roentgen-Thorax mit Berichten (MIMIC-CXR), CT und MR, Histopathologie, ophthalmologische und dermatologische Bilder, medizinische Texte und Fragen; oeffentliche und proprietaere Datensaetze |
| Lizenz | Health AI Developer Foundations Terms |
| Quelle | https://huggingface.co/google/medgemma-1.5-4b-it |

> **Hinweis:** Vollstaendige Informationen zu Trainingsdaten, Datenquellen und
> Evaluierungsmetriken des Upstream-Modells sind im Google MedGemma Technical
> Report dokumentiert. Fuer regulatorische Pruefzwecke wird empfohlen, den
> aktuellen Technical Report heranzuziehen.

---

## 4. Evaluationsmetriken (Upstream)

Googles eigene Angaben zu MedGemma 1.5 4B, in Prozent:

| Benchmark | Aufgabe | Metrik | MedGemma 1.5 4B |
|-----------|---------|--------|-----------------|
| CheXpert | Chest X-Ray Klassifikation | Macro F1 (5 Befunde) | 48.2 |
| MIMIC-CXR | Chest X-Ray Klassifikation | Macro F1 (5 Befunde) | 89.5 |
| MIMIC-CXR | Radiologie-Report-Generierung | RadGraph F1 | 27.2 |
| CT-RATE | CT Klassifikation (18 Befunde) | Macro F1 | 27.0 |
| VQA-RAD | Radiologisches Visual Q&A | Accuracy (geschlossene Fragen) | 70.2 |
| MedQA | Medizinisches QA | Accuracy | 69.1 |

> Ueber die Qualitaet der Berichte in Radiolyze sagen die Benchmarks nichts; sie wurde
> nicht gemessen.
> Lokale Validierungsmessungen fuer den spezifischen Einsatzkontext (DE, klinische
> Praxis) muessen vom Betreiber separat erhoben werden (Art. 9 EU AI Act).

---

## 5. Bekannte Einschraenkungen & Biases

| Einschraenkung | Beschreibung | Mitigation in Radiolyze |
|---------------|-------------|------------------------|
| Sprachbias | Google hat ueberwiegend auf Englisch evaluiert; in deutschen Berichten koennen Nuancen fehlen, oder die Antwort kommt auf Englisch | Keine. Der Prompt bittet um die Sprache des Befundtexts, "wenn moeglich" |
| Populationsbias | Viele der Trainingsdatensaetze stammen aus US-Einrichtungen | Keine; lokale Validierung noetig |
| Mehrere Bilder | Google hat ueberwiegend einzelne Bilder evaluiert, nicht das Verstaendnis mehrerer | Keine. Radiolyze sendet bis zu 16 aktuelle Bilder und 8 der Voruntersuchung |
| Modalitaetsbias | Trainiert unter anderem mit Roentgen-Thorax, CT und MR; andere Modalitaeten kommen in den Benchmarks nicht vor | Lokalisierung nur auf Roentgen-Thorax; Textvorschlaege sind nicht eingeschraenkt |
| Halluzinationen | Wie alle LLMs kann MedGemma Befunde generieren, die nicht im Bild vorhanden sind | Text ist ein Vorschlag; ein Mensch muss unterschreiben. Die QA-Checks vergleichen Text und Bild nicht |
| Bildqualitaet | Schlechte DICOM-Qualitaet (Bewegungsartefakte, Rauschen) reduziert Genauigkeit | Keine; die Bildqualitaet wird nicht geprueft |
| Konfidenz | Das Modell liefert keine Zahl. Die App zeigt den eingestellten Standardwert (`VLLM_DEFAULT_CONFIDENCE`, 0 %) | Angabe ignorieren |

---

## 6. Inference-Konfiguration in Radiolyze

| Parameter | ENV-Variable | Standardwert |
|-----------|-------------|--------------|
| Modellname in Anfragen | `INFERENCE_MODEL_VERSION`, sonst `VLLM_MODEL_NAME` | `medgemma-radiology` |
| Endpunkt | `VLLM_BASE_URL` | `http://vllm-medgemma:8000/v1` |
| Temperatur | `VLLM_TEMPERATURE` | 0.1 (nicht deterministisch) |
| Max Tokens | `VLLM_MAX_TOKENS` | 4096 |
| Guided JSON | `VLLM_GUIDED_JSON` | `true`, fuer strukturierte Outputs |

Die ersten beiden stehen fest in `docker-compose.yml`; dort oder in einem Overlay aendern.

---

## 7. Audit-Trail

Jeder Inference-Aufruf erzeugt einen `InferenceJob`-Eintrag mit:

- `model_version` (der konfigurierte Name wie `medgemma-radiology`, oder `mock-…` bei Demo-Text; nicht die Revision des Modells)
- `input_hash` (SHA-256 ueber Studien-ID, Befundtext und Bild-Referenzen)
- `queued_at`, `started_at`, `completed_at`
- `summary_text`, der vom Modell gelieferte Text
- `metadata` mit `image_refs` (InstanceUIDs, Frame-Indices) und der Version der Prompts

---

## 8. Versionierung & Update-Prozess

1. Modell im Kommando von `vllm-medgemma` aendern und den Container neu starten.
2. Zugleich `--served-model-name` und die Namen aus der Tabelle oben aendern. Sonst tragen die Ergebnisse beider Modelle im Audit-Log denselben Namen.
3. Nach einem Update die Drift-Seite engmaschig beobachten. Sie zeigt Fehler und QA-Ergebnisse, nicht die medizinische Qualitaet.
4. Jedes neue Modell vor dem Einsatz validieren.

---

## 9. Kontakt & Verantwortung

- **Modell-Hersteller:** Google (`google/medgemma-1.5-4b-it`)
- **Systembetreiber / Inverkehrbringer:** (TBD Organisation – Annex IV § 1)
- **Technischer Ansprechpartner:** (TBD)

