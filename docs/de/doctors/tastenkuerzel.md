# Tastenkürzel

Die App hat eine eigene Übersicht: Benutzermenü (oben rechts) → **Tastaturkürzel**.

Außer den Kombinationen mit `Ctrl` (`Strg`) wirken die Kürzel nicht, solange der Cursor in einem Textfeld steht. Auf dem Mac gilt `Cmd` wie `Ctrl`.

---

## Allgemein (alle Modi)

| Tastenkürzel | Aktion |
|---|---|
| `Ctrl + S` | Befund und Beurteilung speichern |
| `Ctrl + Enter` | Bericht freigeben (öffnet den Freigabe-Dialog, falls der Bericht freigegeben werden kann) |

## Sprachdiktat

| Tastenkürzel | Aktion |
|---|---|
| `Ctrl + M` | Mikrofon ein- / ausschalten |

---

## Stack-Viewer (Standard 2D)

### Werkzeuge

| Tastenkürzel | Aktion |
|---|---|
| `Z` | Zoom-Modus aktivieren |
| `P` | Pan-Modus aktivieren |
| `M` | Messwerkzeug (Lineal) aktivieren |
| `R` | Zoom, Position und Fensterung zurücksetzen, zum ersten Bild gehen, Werkzeug „Fenster/Level“ aktivieren |

### Navigation

| Tastenkürzel | Aktion |
|---|---|
| `↑` oder `W` | Vorheriges Bild |
| `↓` oder `S` | Nächstes Bild |
| Mausrad | Durch Bilder scrollen |

### Maussteuerung (Stack)

| Steuerung | Aktion |
|---|---|
| Linksklick + Ziehen | Aktives Werkzeug (Zoom, Pan, Messen, Fensterung) |
| Mausrad | Durch Bilder scrollen |

Das Werkzeug „Fenster/Level“ gibt es nur in der Toolbar. Der Tooltip dort nennt `W`, diese Taste geht aber zum vorherigen Bild.

---

## MPR-Viewer (Multiplanare Rekonstruktion)

Verfügbar für CT-, MR- und PET-Serien mit mindestens 10 Bildern.

### Layout

| Tastenkürzel | Aktion |
|---|---|
| `1` | Axiale Ansicht maximieren |
| `2` | Sagittale Ansicht maximieren |
| `3` | Koronare Ansicht maximieren |
| `Esc` | Zurücksetzen: alle drei Ebenen anzeigen, MIP aus |

Dieselbe Zahl noch einmal zeigt ebenfalls alle drei Ebenen.

### Projektion

| Tastenkürzel | Aktion |
|---|---|
| `M` | MIP (Maximum-Intensitäts-Projektion) ein-/ausschalten |

### Maussteuerung (MPR)

| Steuerung | Aktion |
|---|---|
| Linksklick | Fadenkreuz verschieben |
| Rechtsklick + Ziehen | Pan |
| `Shift` + Linksklick + Ziehen | Fensterung / Helligkeit |

---

## 3D-Viewer (Volume Rendering / VRT)

Verfügbar für CT-, MR- und PET-Serien mit mindestens 10 Bildern.

### Presets

Die Presets sind für CT gemacht.

| Tastenkürzel | Aktion |
|---|---|
| `1` | Knochen-Preset |
| `2` | Lungen-Preset |
| `3` | Weichteil-Preset |
| `4` | Angiographie-Preset |
| `5` | Muskel/Knochen-Preset |

### Anatomische Ansichten

| Tastenkürzel | Aktion |
|---|---|
| `A` | Anteriore Ansicht |
| `P` | Posteriore Ansicht |
| `L` | Linke Lateralansicht |
| `R` | Rechte Lateralansicht |
| `S` | Superiore (kraniale) Ansicht |
| `I` | Inferiore (kaudale) Ansicht |

### Maussteuerung (3D)

| Steuerung | Aktion |
|---|---|
| Linksklick + Ziehen | 3D-Modell rotieren |
| Rechtsklick + Ziehen | Pan |
| `Esc` | Kamera, Preset und Einstellungen zurücksetzen |

---

!!! note "Tastenkürzel je nach Viewer-Modus"
    Einige Tasten (`M`, `P`, `R`, `S`) haben je nach aktivem Viewer-Modus (Stack, MPR oder 3D) unterschiedliche Funktionen. Den aktiven Modus zeigen die Schaltflächen über dem Bild.
