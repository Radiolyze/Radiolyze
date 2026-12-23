# Datenfluss

## Befund-Workflow

1. **Queue Auswahl**: Radiologe waehlt Study.
2. **DICOM Load**: Viewer laedt DICOMweb-Stack aus Orthanc ueber den `/dicom-web`-Proxy.
3. **ASR Diktat**: Audio -> ASR -> Findings Text.
4. **KI-Vorschlag**: Auf Anforderung schlaegt MedGemma eine Beurteilung vor oder, allein aus den Bildern, einen Befund. Teil des Berichts wird er, wenn der Radiologe ihn speichert.
5. **QA Checks**: Vollstaendigkeit, eigene Regeln, Erinnerung an Leitlinien.
6. **Kritische Befunde**: Der gespeicherte Text wird darauf durchsucht; jeden muss jemand bestaetigen.
7. **Freigabe**: Der Radiologe unterschreibt den gespeicherten Text, den er offen hat. Danach sind nur Nachtraege moeglich.
8. **Export**: JSON oder DICOM SR, PDF ueber die API. Der DICOM-Export eines unterschriebenen Berichts wird auch in Orthanc abgelegt.
9. **Audit**: Die Schritte werden ins Audit Log geschrieben.

## Datenformate

- DICOM (Bilddaten)
- JSON (Report, QA, Audit)
- DICOM SR (Basic Text SR oder JSON)
- Image URLs / lokale Bildpfade fuer Multimodal Inference (gerenderte Frames; Schichten eines Volumens als PNG)
- Image Refs (Study/Series/Frame Metadaten, role=current|prior)
- Evidence Indices (Rueckverweis auf Image Manifest)

## Fehlerfall

- Inference Down -> der Job schlaegt sichtbar fehl, der Bericht laesst sich weiter von Hand schreiben
- DICOM Load Failure -> Retry oder alternative Quelle
