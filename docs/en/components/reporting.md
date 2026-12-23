# Reporting Components

## FindingsPanel

- ASR dictation. Opening another report ends the recording; the text goes to the report it was started for
- Button "AI Analysis" (AI suggestion from the images for findings and impression)
- Confidence bar
- Edit mode. "Save" stores findings and impression together
- Read-only once the report is signed

## ImpressionPanel

- AI suggestion with model, status and evidence images. It fills an empty field; where text exists, the user can append it or replace the text, with undo. Demo text without a model is marked
- QA status/warnings
- Sign-off via `ApprovalDialog`, which shows the patient and the text. Not possible with a failed QA check, an empty field or a critical finding nobody has acknowledged
- DICOM SR export (JSON or DICOM). The DICOM export of a signed report is also stored in the PACS

## CriticalFindingBanner

Critical findings in the saved text, with a button to acknowledge them. Nobody is notified.

## DraftNotice

Unsaved text of the user that differs from the saved one, for example after a change by somebody else: keep or discard.

## AddendumPanel

Signed supplements to a signed report.

## ReportDiffPanel

Compares the text with earlier reports of the patient.

## QAChecklist

Collapsible list of QA checks including status and message.

## TemplatesPanel

Inserts the section headings of a template into the findings. The templates are built into the frontend (`src/data/mockData.ts`); those of the API (`/api/v1/report-templates`) are not used yet.

## GuidelinesPanel

Searches the guidelines of the backend, at first for the beginning of the findings.
