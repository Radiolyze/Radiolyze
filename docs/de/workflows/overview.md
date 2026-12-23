# Workflows-Übersicht

Radiolyze ist auf drei Kern-Workflows für die Befundung optimiert. Wählen Sie den passenden für Ihren Fall:

| Workflow | Geeignet für |
|---|---|
| [Fast Reporting](fast-report.md) | Einzelne Routinestudie (CXR, Übersichtsaufnahme) |
| [Komplexer Fall](complex-case.md) | CT/MR mit mehreren Serien und Vorvergleich |
| [Batch Reporting](batch-reporting.md) | Viele Berichte, mehrere auf einmal freigeben |

---

## Gemeinsames Workflow-Muster

Alle drei Workflows folgen demselben Grundmuster:

```
1. Studie wählen      ← Arbeitsliste-Sidebar
2. Bilder prüfen      ← DICOM-Viewer (mittleres Panel)
3. Befund erfassen    ← Panel „Befund“ (rechts, Sprache oder getippt)
4. Beurteilung        ← Von Ihnen geschrieben, auf Wunsch aus einem KI-Entwurf
5. Speichern, QA      ← Automatische Prüfungen, kritische Befunde
6. Freigabe           ← Obligatorische Prüfung und Signatur
```

Das Statusfeld im Viewer zeigt, ob Diktat, KI oder QA gerade läuft.

---

## Welchen Workflow soll ich verwenden?

```
Start
 │
 ├─ Ist es ein Röntgen-Thorax oder eine Übersichtsaufnahme?
 │   └─ JA → Fast Reporting
 │
 ├─ Hat die Studie mehrere Serien oder benötigt Vorvergleich?
 │   └─ JA → Komplexer Fall
 │
 └─ Bearbeite ich mehrere Studien hintereinander aus einer Warteschlange?
     └─ JA → Batch Reporting
```

---

## KI-Unterstützung in allen Workflows

In jedem Workflow steht das KI-Modell (MedGemma) zur Verfügung, um:

- **Bilder zu analysieren** und einen Befund vorzuschlagen
- **Eine Beurteilung zu entwerfen** aus Ihrem dokumentierten Befund

Die QA-Prüfungen sind feste Regeln und nutzen die KI nicht.

Die KI ist optional und läuft nur, wenn Sie sie starten. Ihr Text ist ein Vorschlag, bis Sie ihn speichern.

!!! info "Keine KI ohne GPU-Overlay"
    Ohne das GPU-Overlay liefern die KI-Schaltflächen erfundenen Demo-Text, der so gekennzeichnet ist. Das Diktat braucht dann das Whisper-Overlay. Tippen geht immer.

---

## Tastenkürzel in allen Workflows

| Tastenkürzel | Aktion |
|---|---|
| `Ctrl + M` | Sprachdiktat-Mikrofon ein-/ausschalten |
| `Ctrl + S` | Entwurf speichern |
| `Ctrl + Enter` | Bericht freigeben |

Vollständige Referenz: [Tastenkürzel](../doctors/tastenkuerzel.md)

---

## Audit und Compliance

Der Audit-Trail hält zu jedem Bericht fest:

- Wer ihn wann angelegt, geöffnet, gespeichert, exportiert und freigegeben hat
- KI-Jobs mit dem Namen des Modells und dem Anfang des gelieferten Textes
- QA-Ergebnisse und bestätigte kritische Befunde

Frühere gespeicherte Fassungen des Textes stehen in der Datenbank, nicht im Audit-Trail. Die Seite **Verlauf** zeigt die Events. Das soll Artikel 12 und 14 des EU AI Act unterstützen; ob es ausreicht, wurde nicht bewertet.
