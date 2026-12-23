# Reporting Komponenten

## FindingsPanel

- ASR Diktat. Das Oeffnen eines anderen Berichts beendet die Aufnahme; der Text gehoert zu dem Bericht, fuer den sie begann
- Button "KI-Analyse" (KI-Vorschlag aus den Bildern fuer Befund und Beurteilung)
- Confidence Bar
- Edit Mode. "Speichern" sichert Befund und Beurteilung zusammen
- Nur lesbar, sobald der Bericht unterschrieben ist

## ImpressionPanel

- KI-Vorschlag mit Modell, Status und Evidenzbildern. Er fuellt ein leeres Feld; wo Text steht, kann der Benutzer ihn anhaengen oder den Text ersetzen, mit Rueckgaengig. Demo-Text ohne Modell ist markiert
- QA Status/Warnungen
- Freigabe via `ApprovalDialog`, der Patient und Text zeigt. Nicht moeglich bei fehlgeschlagener QA-Pruefung, leerem Feld oder einem kritischen Befund, den niemand bestaetigt hat
- DICOM SR Export (JSON oder DICOM). Der DICOM-Export eines unterschriebenen Berichts wird auch im PACS abgelegt

## CriticalFindingBanner

Kritische Befunde im gespeicherten Text, mit einem Button zum Bestaetigen. Es wird niemand benachrichtigt.

## DraftNotice

Ungespeicherter eigener Text, der vom gespeicherten abweicht, etwa nach einer Aenderung durch andere: behalten oder verwerfen.

## AddendumPanel

Unterschriebene Nachtraege zu einem unterschriebenen Bericht.

## ReportDiffPanel

Vergleicht den Text mit frueheren Berichten des Patienten.

## QAChecklist

Collapsible Liste mit QA Checks inkl. Status und Message.

## TemplatesPanel

Fuegt die Abschnittsueberschriften einer Vorlage in den Befund ein. Die Vorlagen sind ins Frontend eingebaut (`src/data/mockData.ts`); die der API (`/api/v1/report-templates`) werden noch nicht verwendet.

## GuidelinesPanel

Durchsucht die Leitlinien des Backends, anfangs nach dem Beginn des Befunds.
