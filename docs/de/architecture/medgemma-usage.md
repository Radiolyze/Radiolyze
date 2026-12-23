# MedGemma 1.5 Nutzung im Projekt (Bestandsaufnahme)

## Ziel und Abgrenzung
- Fokus: Nutzung der MedGemma-1.5-Faehigkeiten im bestehenden Produkt.
- Kein Fine-Tuning: Es geht nur um aktuelle Laufzeitnutzung und um Datenerhebung fuer spaetere Auswertungen.

## Methodik und Quellen im Repo
- Laufzeit-Inferenz: `backend/app/inference_clients/`, `backend/app/api/inference.py` (Routen) mit `backend/app/services/inference_queue/` (Enqueuing, Job-Payloads, Status), `backend/app/tasks.py`
- Bildquellen und Auswahl: `src/hooks/useDicomSeriesInstances.ts`, `src/hooks/reporting/inferenceHelpers.ts`, `src/hooks/useReport.ts`
- Deployment: `docker-compose.yml`
- Viewer und Vergleich: [Viewer Komponenten](../components/viewer.md), `src/components/Viewer/*`, `src/hooks/usePriorStudies.ts`
- Annotationen/Datenerhebung: `backend/app/api/annotations.py`, `backend/app/api/training.py` (Routen) mit `backend/app/services/training_export/` (Datensatzformate, ZIP, Frame-Abruf), `src/types/annotations.ts`
- Audit/Compliance: [Audit Logging](../compliance/audit-logging.md), `backend/app/audit.py`

## Kurzfazit
Die App nutzt MedGemma 1.5 fuer multimodale Bild-Text-Inferenz (Beurteilung, Lesen
der Bilder) auf gerenderten Frames der aktuellen und einer frueheren Serie sowie fuer
Rahmen um Befunde auf Roentgen-Thorax-Aufnahmen. Das Backend kann ausserdem ein
CT/MR-Volumen analysieren und zwei Serien vergleichen, beide auf dem Server gerendert;
**diese beiden gibt es nur ueber die API, die App hat dafuer noch keine Buttons**. Das
Volumen wird als Folge von Schichten uebergeben, nicht als echte 3D-Daten.
WSI/Pathologie und EHR-Dokumente sind nicht angebunden.

## Abgleich: MedGemma-1.5-Faehigkeiten vs. Implementierung

| Faehigkeit | Status | Umsetzung im Projekt | Hinweise |
| --- | --- | --- | --- |
| Multimodal (Text + Bilder) | genutzt | vLLM Chat-Completion mit `image_url` Content; Prompts fuer Summary/Impression | `backend/app/inference_clients/` |
| Multi-Frame/Serien-Input | genutzt | Das Frontend waehlt Frames gleichmaessig aus der Serie | `src/hooks/reporting/inferenceHelpers.ts` |
| Longitudinal (Current + Prior) | genutzt / nur API | Fruehere Frames mit Rolle und Zeitabstand in der Beurteilung; strukturierter Vergleich ueber `/api/v1/inference/comparison` | `backend/app/inference_clients/comparison.py:generate_comparison_text` |
| 3D Volumenanalyse | nur API | Segmenter `/preprocess/medgemma` rendert DICOM CT/MR zu ≤85 gefensterten 896×896-Schichten | `services/segmenter/app/medgemma_preprocess.py`, `backend/app/inference_clients/volume.py:generate_volume_inference_summary` |
| Anatomische Lokalisierung/Detektion | genutzt (Roentgen-Thorax) | Endpunkt fuer CR/DX mit den Modi `cxr_finding` und `cxr_anatomy` (die App nutzt den ersten); jeder Rahmen hat eine `category` (`pathological`/`anatomical`/`other`), nach der der Viewer ihn faerbt | `backend/app/inference_clients/localize.py:generate_localize_findings`, `backend/app/services/inference_queue/localize.py` |
| Evidence/Provenienz | genutzt | Evidence-Indices werden aus Modellantwort extrahiert und im UI referenziert | `backend/app/inference_clients/`, `src/components/RightPanel/ImpressionPanel.tsx` |
| WSI/Pathologie | nicht | Keine WSI-Pipeline, keine Tile-Verarbeitung | - |
| Klinische Dokumente/EHR | nicht | Keine EHR-Importe; nur Report-Text im System | - |
| Speech (MedASR) | genutzt | ASR Service via vLLM; UI nimmt Diktat auf | `backend/app/asr_providers.py`, `src/hooks/useASR.ts` |

## Ergaenzung: 3D-Daten und MedGemma-Inputformat

### Chat/Multimodal Format
- vLLM nutzt ein OpenAI-kompatibles Chat-Format mit multimodalem `content`.
- Das Projekt sendet `image_url` Eintraege (WADO-RS URLs oder base64 Data-URLs).
- Keine direkte Uebergabe von DICOM/NIfTI; alles laeuft ueber gerenderte 2D-Bilder.
- Referenzen: `backend/app/image_encoder.py` (`_build_multimodal_content`, `_encode_image_path`).

### Zwei Pipelines
1. **2D-Frames** (`/api/v1/inference/queue`): WADO-RS-Frames, die das Frontend auswaehlt
   (standardmaessig 16 aktuelle / 8 fruehere). vLLM ruft sie bei Orthanc ab. Der Prompt
   nennt zu jedem Bild Rolle, Studiendatum, Serie, Modalitaet, Frame, Schichtdicke und
   Pixelabstand.
2. **Volumen** (`/api/v1/inference/volume`, `/comparison`): Der Segmenter laedt die
   DICOM-Serie, fenstert je nach Modalitaet, skaliert auf 896×896 und liefert die Schichten
   (standardmaessig 64, hoechstens 85) als eingebettete `data:image/png;base64`-Bilder. Der
   Prompt nennt ihre Reihenfolge.

- vLLM laeuft mit `--max-model-len 32768` (85 Schichten sind etwa 21.760 Vision-Token,
  dazu Prompt und Ausgabe) und `VLLM_MAX_TOKENS=4096`.
- `VLLM_GUIDED_JSON=true` verlangt von vLLM JSON und schickt das Schema mit. Das Backend
  prueft die Antwort dagegen. Eine Antwort, die nicht passt, wird trotzdem verwendet, ausser
  `VLLM_SCHEMA_STRICT=true` laesst den Job fehlschlagen.
- Referenzen: `docker-compose.yml`, `backend/app/vllm_client.py`, `backend/app/schema_validator.py`.

### Fenster-Presets (Volumen-Preprocessor)
| Modalitaet | Preset | Center / Width | Hinweise |
| --- | --- | --- | --- |
| CT (auto) | `mediastinum` | 40 / 400 HU | Woerter in der Serienbeschreibung waehlen ein anderes: `lung`, `thorax`, `chest`; `bone`; `abd`, `liver`, `pelvis` |
| CT (Lunge) | `lung` | -600 / 1500 HU | |
| CT (Knochen) | `bone` | 300 / 1500 HU | |
| CT (Abdomen) | `abdomen` | 40 / 400 HU | |
| MR | `mr` | 1./99. Perzentil | Robuste Skalierung pro Schicht, kein festes Center/Width |

## Datenerhebung (ohne Fine-Tuning)

### Was erfasst wird
- DICOM-Frame-Referenzen: Study/Series/Instance/Frame, WADO-URL, Studiendatum, Modality, Rolle, Zeitabstand, Pixelabstand, Schichtdicke, Orientierung und Position.
- Reports: Findings/Impression, QA-Status, QA-Warnungen; welche Voruntersuchung daneben offen war (`report_comparisons`).
- Inferenz-Metadaten: Modellname, Input-Hash, die ersten 240 Zeichen der Ausgabe, Evidence-Indices, Prompt-Version und Fingerprint, Schema-Version; bei Volumen Fenster, Strategie und Anzahl der Schichten.
- Annotationen: 2D-Geometrie (Bounding Box/Handles), Labels, Kategorie, Schweregrad, Laterality, Region.
- Audit-Events: Ereignis-Typ, Actor, Zeitstempel, Metadaten, Quelle.

### Wo gespeichert/exportiert
- DB Tabellen: `reports`, `inference_jobs`, `annotations`, `audit_events`.
- Export der Annotationen: COCO-, HuggingFace- oder Radiolyze-Format, auf Wunsch mit Bildern.

## Offene Punkte
1. Keine Oberflaeche fuer Volumenanalyse und KI-Vergleich.
2. Bei Volumen werden die Instance-UIDs der gesendeten Schichten nicht gespeichert, nur ihre Anzahl und die Einstellungen.
3. Evidence ist nicht mit Annotationen verknuepft.
4. Findings und Impression sind Freitext; keine normalisierten Ontologien (RadLex, SNOMED).
5. Leitlinien und Templates kommen nicht in die Prompts.
6. Kein Wiederholen eines Jobs mit denselben Bildern und keine Golden Sets zur Auswertung.
7. WSI, Dermatologie und Ophthalmologie werden nicht unterstuetzt.
