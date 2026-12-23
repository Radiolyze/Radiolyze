# Batch-Reporting-Workflow

**Geeignet für:** Viele Berichte abarbeiten und mehrere auf einmal freigeben

---

## Wann diesen Workflow verwenden

Batch Reporting verwenden, wenn:

- Sie sehen möchten, welche Berichte noch offen sind
- Sie einen Bericht nach Patient oder Accession-Nummer suchen
- Sie mehrere Routine-Berichte geprüft haben und zusammen unterschreiben möchten

---

## Zugang zum Batch-Dashboard

Oben rechts auf das Kachel-Symbol (**Batch-Reporting**) klicken oder `/batch` öffnen. Die Seite zeigt:

- Zahlen über der Liste: gesamt, ausstehend, Entwürfe, freigegeben, durchschnittliche Bearbeitungszeit, QA-Auffälligkeiten
- Ein Suchfeld und Filter für Status und Modalität
- Die Berichte, neueste zuerst

Die Liste enthält die neuesten 200 Berichte. Gibt es mehr, weist ein Hinweis darauf hin, dass ältere in der Liste und den Zahlen fehlen. Einen Bericht gibt es, sobald seine Studie bei jemandem in der Arbeitsliste stand.

---

## Schritt für Schritt

### 1. Bericht finden

| Spalte | Bedeutung |
|---|---|
| Patient | Name und Patienten-ID |
| Accession | Accession-Nummer |
| Studie | Beschreibung, Modalität, Untersuchungsdatum |
| Status | Ausstehend, In Bearbeitung, Entwurf, Freigegeben, Finalisiert |
| QA | Ergebnis der Prüfungen für den gespeicherten Text |
| Priorität | Derzeit immer „Normal“; die Priorität aus dem PACS wird nicht gelesen |
| *(ohne Titel)* | Wer den Bericht freigegeben hat |
| TAT | Minuten zwischen Anlage und letzter Änderung |

Der Filter **Entwurf** zeigt, was auf die Freigabe wartet. Sortieren lassen sich die Spalten nicht.

---

### 2. Bericht öffnen

In der Zeile auf **Öffnen** klicken. DICOM-Viewer und Befundungs-Panels laden.

Die KI läuft nicht vorab. Starten Sie sie im Workspace, wenn Sie einen Entwurf möchten.

---

### 3. Prüfen

1. **Bilder ansehen** und mit dem Text vergleichen.
2. **Bei Bedarf korrigieren** — **Bearbeiten** klicken, dann speichern.
3. **QA prüfen** und kritische Befunde bestätigen.

!!! warning "Tempo reduziert nicht die Verantwortung"
    Jeder Bericht muss geprüft werden. Keinen Bericht freigeben, den Sie nicht gelesen haben. Ein KI-Entwurf kann falsch sein.

---

### 4. Freigeben

Im Workspace freigeben (`Ctrl + Enter`, dann bestätigen) oder zurück zur Batch-Seite gehen und mehrere Berichte zusammen freigeben.

---

## Massenaktionen

Berichte links in der Zeile ankreuzen, dann:

- **Freigeben** — unterschreibt die ausgewählten Entwürfe, deren QA-Ergebnis „Bestanden“ ist und die Sie in der aktuellen Fassung geöffnet haben. Der Dialog listet sie auf und nennt, wer unterschreibt. Die übrigen bleiben außen vor; „Noch nicht geöffnet“ markiert die, die Sie noch öffnen müssen. Ein Bericht mit unbestätigtem kritischem Befund oder fehlgeschlagener Prüfung wird abgelehnt
- **Exportieren** — lädt die ausgewählten Berichte als DICOM SR herunter. Unterschriebene werden auch im PACS abgelegt

Berichte mit dem QA-Ergebnis „Warnung“ müssen einzeln im Workspace freigegeben werden. Löschen lassen sich Berichte hier nicht.

---

## Verwandte Seiten

- [Fast-Reporting-Workflow](fast-report.md) — für einzelne Fälle
- [Komplexer-Fall-Workflow](complex-case.md) — wenn sich ein Fall als komplex herausstellt
- [Tastenkürzel](../doctors/tastenkuerzel.md) — vollständige Tastenkürzel-Referenz
