# MedGemma — Modell-Tiefeneinblick

Wie Radiolyze das MedGemma-Modell nutzt: Konfiguration, strukturierte Ausgabe und Audit-Trail. Benchmarks, Trainingsdaten und Bias stehen in der [MedGemma Model Card](../compliance/model-card-medgemma.md).

---

## Modell-Übersicht

| Feld | Wert |
|---|---|
| Modellfamilie | MedGemma (Google) |
| Variante | `google/medgemma-1.5-4b-it`, festgelegt in `docker-compose.yml` |
| Name gegenüber dem Backend | `medgemma-radiology` (`--served-model-name`) |
| Modalität | Multimodal: Text + medizinische Bilder (JPEG/PNG) |
| Serving-Framework | vLLM (OpenAI-kompatibler Chat-Completions-Endpunkt) |
| Rolle in Radiolyze | Vorschläge für Befund und Beurteilung, Rahmen auf Röntgen-Thorax-Aufnahmen, Analyse von Volumen und Vergleiche (API) |

MedGemma ist ein **allgemeines medizinisches multimodales Modell**, kein reines Radiologie-Modell. Radiolyze führt **kein Fine-Tuning** durch.

---

## Vom Bild zum Vorschlag

1. Orthanc rendert Frames via WADO-RS. Bei Volumen rendert der Segmenter die Schichten als PNG mit 896×896.
2. Das Backend setzt sie als `image_url`-Inhalt in die Chat-Completion-Anfrage, zusammen mit Prompt und Befundtext.
3. Das Modell antwortet mit JSON: Text und die Indices der Bilder, auf die er sich bezieht.
4. Die App zeigt den Text als Vorschlag und die Bilder als Evidenz.

Pro Aufruf gehen bis zu 16 Frames der aktuellen Studie und 8 einer Voruntersuchung mit (`VITE_INFERENCE_MAX_FRAMES_CURRENT`, `VITE_INFERENCE_MAX_FRAMES_PRIOR`). Ein Schalter im Impression-Panel schickt stattdessen alle Frames; eine lange Serie sprengt dann den Kontext des Modells, und der Job schlägt fehl. Details: [Inferenz-Architektur](../architecture/medgemma-usage.md).

---

## Bekannte Einschränkungen

| Einschränkung | Beschreibung | Mitigation in Radiolyze |
|---|---|---|
| Halluzinationen | Wie alle LLMs kann MedGemma Befunde beschreiben, die nicht im Bild sind | KI-Text ist ein Vorschlag, bis ein Mensch ihn speichert, und ein Mensch muss unterschreiben |
| Sprache | Die Prompts sind englisch und verlangen die Sprache des Befundtexts. Übersetzt wird nichts | Radiologe prüft den Text |
| Populations- und Modalitätsbias | Siehe Model Card | Lokale Validierung, siehe [Validierungsleitfaden](validation.md) |
| Bildqualität | Schlechte Bilder reduzieren die Genauigkeit; die App prüft die Bildqualität nicht | Radiologe prüft die Bilder |
| Auswahl der Bilder | Meist wird nur ein Teil der Frames einer Serie gesendet. Ein Befund dazwischen wird nicht gesehen | Evidenzbilder zeigen, worauf sich die Antwort bezieht |
| Kein klinischer Kontext | Das Modell kennt weder Anamnese noch Labor, nur den Befundtext | Radiologe bezieht den Kontext ein |
| Keine Konfidenz | vLLM liefert keine. Die angezeigte Zahl ist ein fester Standardwert (0) | — |

---

## Inferenz-Konfiguration

| Parameter | Wo | Wert | Hinweise |
|---|---|---|---|
| Modell | `command` von `vllm-medgemma` in `docker-compose.yml` | `google/medgemma-1.5-4b-it` | Siehe [Modell-Wechsel](model-switching.md) |
| vLLM-Endpunkt | `VLLM_BASE_URL` in `docker-compose.yml` | `http://vllm-medgemma:8000/v1` | Auf dem Host: `http://localhost:8002/v1` |
| Temperatur | `VLLM_TEMPERATURE` in `.env` | `0.1` | Niedrige Temperatur = deterministischer |
| Max. Token | `VLLM_MAX_TOKENS` in `.env` | `4096` | Grenze für die Antwort |
| JSON-Ausgabe | `VLLM_GUIDED_JSON` in `.env` | `true` | |
| Strenges Schema | `VLLM_SCHEMA_STRICT` in `.env` | `false` | `true`: Eine Antwort, die nicht zum Schema passt, lässt den Job fehlschlagen |
| Kontext | `--max-model-len` in `docker-compose.yml` | `32768` | |
| Frames | `VITE_INFERENCE_MAX_FRAMES_CURRENT` / `_PRIOR` in `.env` | `16` / `8` | Mit `prod.yml` fest eingebaut: Frontend neu bauen |

**Kontextbudget:**

```
Jedes Bild mit 896x896 ≈ 256 Token
16 + 8 Frames ≈ 6.144 Bild-Token
64 Schichten eines Volumens ≈ 16.384 Bild-Token (höchstens 85 ≈ 21.760)
+ Prompt + bis zu 4.096 Token für die Antwort
```

---

## Strukturierter Output

Die Prompts verlangen ein JSON-Objekt, und die Anfrage enthält das Schema (`response_format`). Die Antwort auf den Prompt `summary`, den beide KI-Buttons nutzen:

```json
{
  "summary": "Keine akuten kardiopulmonalen Befunde. Herzgröße normal.",
  "evidence_indices": [2, 5, 7],
  "limitations": "Seitliche Aufnahme fehlt."
}
```

- `summary`: der vorgeschlagene Text
- `evidence_indices`: die Bilder, auf die sich die Antwort bezieht, gezählt ab 1 in der Reihenfolge, in der sie gesendet wurden
- `limitations`, `confidence` (`low`, `medium`, `high`): optional

`GET /api/v1/inference/schemas` liefert alle Schemas mit ihrer Version.

---

## Audit-Trail-Integration

Jeder Job hinterlässt `inference_queued`, `inference_started` und `inference_completed` oder `inference_failed` im Audit-Log sowie eine Zeile in `inference_jobs`. Das Event `inference_completed` enthält Modellname, Input-Hash, die ersten 240 Zeichen der Antwort, Schema- und Prompt-Version, die Bildreferenzen und die Latenz.

Der `input_hash` ist ein SHA-256-Hash über Study-UID, Befundtext und Bildreferenzen. Weil das Event den Anfang des KI-Texts enthält, ist es wie Patientendaten zu behandeln.

---

## Versionsverwaltung

1. `model_version` ist der Name, den das Backend anfragt, nicht die Gewichte. Wer das Modell wechselt, muss auch den Namen ändern, siehe [Modell-Wechsel](model-switching.md); sonst lassen sich alte und neue Ergebnisse nicht unterscheiden.
2. `docker-compose.yml` legt keine Revision des Modells fest. Für einen festen Stand `--revision <commit>` an den Befehl anhängen.
3. Nach jedem Modellwechsel: neu validieren (siehe [Validierungsleitfaden](validation.md)) und den [Drift-Bericht](../operations/observability.md#drift-monitoring) beobachten.

---

## Verwandte Seiten

- [Modell-Wechsel-Leitfaden](model-switching.md) — Schritt-für-Schritt Backend-Austausch
- [Validierungsleitfaden](validation.md) — Benchmarking und Leistungsmessung
- [GPU-Setup](../admin/gpu-setup.md) — Hardware-Anforderungen und Konfiguration
- [Audit Logging](../compliance/audit-logging.md) — Audit-Trail-Schema
- [Risikomanagement](../compliance/risk-management.md) — KI-Risikoanalyse
