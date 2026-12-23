# Systemkontext

## Akteure

- Radiologe/Radiologin (Befunderstellung und Freigabe)
- PACS / DICOM Quelle (Bilddaten)
- Orthanc (DICOM Routing + DICOMweb)
- FastAPI Orchestrator (Workflow und Audit)
- ASR/Inference Worker (MedASR, MedGemma)
- Compliance Repository (Audit Logs, EU AI Act)

## Kontextdiagramm (Textuell)

1. Radiologe nutzt UI fuer DICOM-Viewer und Report.
2. UI laedt Studien via DICOMweb (Orthanc), ueber einen Proxy, der nur angemeldete Benutzer lesen laesst.
3. Diktat wird an ASR Service uebergeben.
4. Auf Anforderung schlaegt die Inference Pipeline Findings/Impression vor.
5. QA Checks pruefen Vollstaendigkeit, kritische Befunde muessen bestaetigt werden.
6. Nach der Freigabe legt der DICOM SR Export den Bericht auch in Orthanc ab. Die Schritte stehen im Audit Log.

## Nicht-Ziele

- Keine automatische Freigabe ohne menschliche Oversight.
- Keine Speicherung von PHI in Client-Logs.
