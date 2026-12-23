# Klinischer Befundungs-Workflow

Diese Seite führt Schritt für Schritt durch den vollständigen Befundungs-Workflow — von der Studienauswahl bis zur signierten Freigabe.

---

## Überblick

Eine Standard-Befundungssitzung folgt dieser Reihenfolge:

```
Arbeitsliste → Bilder → Befund → Beurteilung (KI optional) → QA → Freigabe
```

---

## Schritt 1: Studie aus der Arbeitsliste wählen

Die Arbeitsliste (**Warteschlange**) steht unten in der linken Sidebar. Jeder Eintrag zeigt Patientenname, Beschreibung der Studie und Status des Berichts.

**Klicken Sie auf eine Studie**, um sie zu laden. Der DICOM-Viewer im mittleren Panel öffnet sich automatisch. Patient, Patienten-ID, Geburtsdatum, Modalität und Untersuchungsdatum stehen oben in der Sidebar. Prüfen Sie sie, bevor Sie beginnen.

!!! tip "Reihenfolge"
    Die neuesten Studien stehen oben, jeweils 25. **Ältere laden** holt weitere. Sortieren oder filtern lässt sich die Liste nicht; einen Bericht suchen können Sie auf der Seite **Batch-Reporting**.

---

## Schritt 2: Bilder prüfen

Sobald die Studie lädt:

1. **Serien navigieren** — die Serienliste in der Sidebar wechselt zwischen Sequenzen (z.B. axial / koronar / sagittal bei CT, PA / lateral bei CXR).
2. **Durch Schichten scrollen** — Mausrad oder Pfeiltasten `↑`/`↓`.
3. **Fensterung anpassen** — CT-Preset in der Toolbar wählen oder das Werkzeug „Fenster/Level“ aktivieren und ziehen.
4. **Messen** — `M` drücken für das Lineal-Werkzeug. Längen stehen in mm, bei Bildern ohne Pixelabstand in px. Messungen werden nicht gespeichert; **Export** in der Toolbar lädt sie als JSON herunter.
5. **Mit Voruntersuchungen vergleichen** — zeigt die Sidebar **Voruntersuchungen**, über dem Bild **Vergleich aktivieren** klicken und dort die Studie wählen.

---

## Schritt 3: Befund diktieren oder tippen

Das Panel **Befund** steht oben in der rechten Spalte.

### Option A: Sprachdiktat (ASR)

1. **Mikrofon-Schaltfläche** klicken oder `Ctrl + M` drücken.
2. Befund deutlich in normaler Geschwindigkeit sprechen.
3. Mikrofon erneut klicken oder `Ctrl + M` drücken zum Stoppen. Erst danach erscheint die Transkription, mit der Uhrzeit davor, am Ende des Befunds.
4. **Bearbeiten** klicken, Text prüfen und korrigieren.

### Option B: Getippte Eingabe

**Bearbeiten** klicken und tippen. **Speichern** speichert Befund und Beurteilung.

### Befund-Struktur

Befund nach Organsystem oder anatomischer Region gliedern, z.B.:

```
Lungen: Keine Infiltrate, kein Pleuraerguss.
Herz: Herzsilhouette normal groß.
Mediastinum: Keine Verbreiterung.
Knochen: Keine akute Fraktur.
```

---

## Schritt 4: KI-Entwurf anfordern

**„Generieren“** im Panel „Beurteilung“ klicken.

Dieser Schritt ist optional. Das System sendet Ihren Befundtext und eine Auswahl der Bilder aus der geöffneten Serie an das KI-Modell. Ein Fortschrittsindikator erscheint während der Verarbeitung. Ohne konfigurierte KI erscheint erfundener Demo-Text, der so gekennzeichnet ist; löschen Sie ihn.

Der KI-Entwurf erscheint im Feld „Beurteilung“ und ist als ungespeichert markiert. Teil des Berichts wird er, wenn Sie speichern oder freigeben.

Die KI läuft nur, wenn Sie sie starten. Steht im Feld schon Text, bleibt er stehen. Der Vorschlag steht dann im Bereich **KI-Analyse**. Dort können Sie ihn einfügen oder Ihren Text durch ihn ersetzen.

**KI-Analyse** im Panel „Befund“ kommt ohne Ihren Text aus: Die KI liest nur die Bilder und schlägt Text für beide Felder vor.

!!! warning "KI-Output immer prüfen"
    Lesen Sie jeden Satz des KI-Entwurfs, bevor Sie ihn übernehmen. KI kann plausibel klingende, aber falsche Texte generieren. Sie sind für den endgültigen Bericht verantwortlich.

---

## Schritt 5: KI-Entwurf prüfen und bearbeiten

1. **Gesamten Entwurf lesen** — mit Ihrem Befund und den Bildern vergleichen.
2. **Bei Bedarf bearbeiten** — **Bearbeiten** klicken und beliebige Teile des Entwurfs ändern.
3. **Bei Bedarf löschen** — wenn der Entwurf ungeeignet ist, Feld leeren und Beurteilung manuell schreiben.
4. **Auf Halluzinationen prüfen** — KI kann Befunde beschreiben, die nicht auf den Bildern sichtbar sind.

Häufige KI-Fehler, auf die zu achten ist:

| KI-Verhalten | Was prüfen |
|---|---|
| Beschreibt einen Befund, den Sie nicht gesehen haben | Entsprechende Bildregion nochmals prüfen |
| Übersieht einen offensichtlichen Befund | Manuell in die Beurteilung aufnehmen |
| Verwechselt Seitenangaben (links/rechts) | Sorgfältig gegen Bilder verifizieren |
| Überschätzt den Schweregrad | Auf tatsächlichen Bildgebungsbefund anpassen |
| Verwendet nicht-standardisierte Terminologie | In hausinternem Stil umschreiben |

---

## Schritt 6: QA-Prüfungen ansehen

**QA-Prüfungen** (rechte Spalte, unterhalb der Beurteilung) zeigt das Ergebnis der automatischen Prüfungen. Sie laufen nach dem Speichern, nach einem KI-Entwurf und bei der Freigabe:

| Prüfung | Was getestet wird | Ergebnis |
|---|---|---|
| Findings vorhanden | Befundtext nicht leer | Verhindert die Freigabe |
| Impression vorhanden | Beurteilung nicht leer | Verhindert die Freigabe |
| Detailgrad | Befund mindestens 50 Zeichen lang | Warnung |
| Fleischner-Kriterien | Erinnerung, wenn der Befund „Rundherd“ enthält | Warnung |

Ihre Einrichtung kann eigene Regeln ergänzen. Die Prüfungen verstehen den Text nicht: Sie finden weder eine falsche Seite noch einen Widerspruch zwischen Befund und Beurteilung.

### Kritische Befunde

Nennt der gespeicherte Text einen kritischen Befund wie einen Pneumothorax oder eine Lungenembolie, erscheint oben in der rechten Spalte ein rotes Banner. Freigeben lässt sich der Bericht erst, wenn Sie **Bestätigen** geklickt und die Kenntnisnahme bestätigt haben.

!!! warning "Es wird niemand benachrichtigt"
    Informieren Sie die zuweisende Praxis oder Station selbst.

---

## Schritt 7: Bericht freigeben

Wenn Sie mit dem Bericht zufrieden sind:

1. **„Freigeben & Abschließen“** klicken — oder `Ctrl + Enter` drücken.
2. Ein Freigabe-Dialog zeigt den Patienten, den finalen Berichtstext und wer unterschreibt: der angemeldete Benutzer.
3. Im Dialog **„Freigeben & Abschließen“** klicken.

Ungespeicherte Änderungen werden vorher gespeichert. Hat jemand anderes den Bericht inzwischen geändert, wird nichts unterschrieben und Sie sehen beide Fassungen.

Der Audit-Trail hält die Freigabe mit Ihrer Identität und dem Zeitpunkt fest. KI-Jobs stehen dort als eigene Einträge, mit dem Namen des Modells.

!!! note "Mehrere Berichte auf einmal freigeben"
    Die Seite **Batch-Reporting** unterschreibt nur Berichte, die Sie in der aktuellen Fassung geöffnet haben. **Öffnen** in der Zeile führt dorthin. Ändert danach jemand den Bericht, öffnen Sie ihn erneut.

!!! warning "Ein freigegebener Bericht lässt sich nicht ändern"
    Korrigieren Sie ihn mit einem **Nachtrag** unterhalb der Beurteilung. Er wird mit Ihrem Namen und dem Zeitpunkt angefügt, erscheint in den Exporten und lässt sich ebenfalls nicht löschen.

!!! info "Was nach der Freigabe passiert"
    Von selbst wird der Bericht nirgendwohin gesendet. **DICOM SR** → **DICOM SR (Binary)** lädt ihn herunter und legt ihn im PACS ab; die App sagt, ob das gelungen ist. Derselbe Text wird beim erneuten Export nicht noch einmal abgelegt. Entwürfe lassen sich herunterladen, kommen aber nicht ins PACS.

---

## Workflow-Unterschiede nach Modalität

| Modalität | Besonderheiten |
|---|---|
| **Röntgen-Thorax (CXR)** | PA und lateral sind eigene Serien oder Bilder; in der Serienliste wechseln oder scrollen. **Frame analysieren** ist verfügbar |
| **CT (Abdomen, Thorax)** | MPR- und 3D-Ansicht ab 10 Bildern; Fensterungs-Presets nutzen; Größenvergleich mit Voruntersuchungen |
| **MR** | Mehrere Sequenzen navigieren; FLAIR, DWI, T1, T2 nach klinischer Fragestellung prüfen |
| **Batch-Modus** | Siehe [Batch-Reporting-Workflow](../workflows/batch-reporting.md) |

---

## Tastenkürzel für diesen Workflow

| Aktion | Tastenkürzel |
|---|---|
| Mikrofon ein/aus | `Ctrl + M` |
| Entwurf speichern | `Ctrl + S` |
| Bericht freigeben | `Ctrl + Enter` |
| Ansicht zurücksetzen | `R` |
| Messwerkzeug | `M` |

Vollständige Referenz: [Tastenkürzel](tastenkuerzel.md)
