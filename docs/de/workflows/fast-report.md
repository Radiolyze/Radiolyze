# Fast-Reporting-Workflow

**Geeignet für:** Routine-Einzelserien-Studien (Röntgen-Thorax, Übersichtsaufnahmen)

---

## Wann diesen Workflow verwenden

Fast Reporting verwenden, wenn:

- Die Studie eine oder zwei Bildserien hat (z.B. PA + lateral bei CXR)
- Kein systematischer Vorvergleich benötigt wird
- Die klinische Fragestellung unkompliziert ist
- Sie eine Arbeitsliste ähnlicher Fälle abarbeiten

Für CT/MR-Studien mit mehreren Serien oder erforderlichem Vorvergleich → [Komplexer-Fall-Workflow](complex-case.md).

---

## Schritt für Schritt

### 1. Aus der Arbeitsliste wählen

Studie in der linken Sidebar-Arbeitsliste anklicken. Die neuesten stehen oben. Der Viewer lädt die Studie automatisch.

**Prüfen:**

- Richtiger Patientenname und Untersuchungsdatum oben in der linken Sidebar
- Bildqualität akzeptabel

---

### 2. Bild systematisch prüfen

Vor dem Diktieren systematisch prüfen:

1. **Orientierung** — PA vs. AP, Lateralaufnahme korrekt beschriftet
2. **Technische Qualität** — Rotation, Inspiration, Belichtung
3. **Lungenfelder** — beide sichtbar; Infiltrat, Erguss, Pneumothorax prüfen
4. **Herz** — Herzsilhouette, Mediastinumbreite
5. **Knochen** — Rippen, Klavikel, sichtbare Wirbelkörper
6. **Weichteile und Sonden** — sichtbare Leitungen oder Sonden

Helligkeit und Kontrast bei Bedarf mit dem Werkzeug „Fenster/Level“ anpassen. Die Presets in der Toolbar sind für CT gemacht.

---

### 3. Befund diktieren

**Mikrofon-Schaltfläche** klicken oder `Ctrl + M` drücken.

Befund nach anatomischer Region sprechen:

> *„Lungen: Keine Infiltrate. Kein Pleuraerguss. Kein Pneumothorax. Herz: Normal groß. Mediastinum: Keine Verbreiterung. Knochen: Keine akute Fraktur erkennbar. Weichteile: Unauffällig."*

Diktat mit `Ctrl + M` stoppen. Erst danach erscheint der Text. Zum Korrigieren **Bearbeiten** klicken.

!!! tip "Tipps für bessere ASR-Genauigkeit"
    - In normalem Tempo sprechen — nicht zu schnell
    - Ausgeschriebene Wörter statt Abkürzungen verwenden
    - Abschnittsweise diktieren mit kurzer Pause zwischen Regionen
    - Nach jedem Abschnitt stoppen und Fehler korrigieren

**Alternative:** **Bearbeiten** klicken und den Befund tippen.

---

### 4. KI-Entwurf generieren

**„Generieren“** im Panel „Beurteilung“ klicken, oder **Bearbeiten** klicken und die Beurteilung selbst schreiben.

Ist das Feld leer, erscheint der Entwurf dort als ungespeicherter Text. Ohne konfigurierte KI ist es erfundener Demo-Text: löschen.

---

### 5. KI-Entwurf prüfen

Entwurf sorgfältig lesen:

- Stimmt sie mit Ihrem Diktat und den Bildern überein?
- Sind Befunde korrekt seitig (links/rechts)?
- Wurden Befunde hinzugefügt, die Sie nicht gesehen haben?
- Ist der Schweregrad korrekt charakterisiert?

Bei Bedarf bearbeiten. Häufige Korrekturen:

| Problem | Maßnahme |
|---|---|
| Falsche Seitenangabe | Direkt im Text korrigieren |
| KI hat nicht gesehenen Befund hinzugefügt | Löschen |
| Schweregrad überschätzt | Formulierung anpassen |
| Fehlender klinischer Kontext | Manuell ergänzen |
| Nicht-standardisierte Terminologie | Im Hausstil umschreiben |

---

### 6. Speichern und QA prüfen

`Ctrl + S` drücken. **QA-Prüfungen** unterhalb der Beurteilung zeigt das Ergebnis für den gespeicherten Text. Geprüft wird auf fehlenden oder sehr kurzen Text, nicht auf eine falsche Seite.

Ein rotes Ergebnis verhindert die Freigabe. Nennt ein rotes Banner einen kritischen Befund, bestätigen Sie ihn; benachrichtigt wird dadurch niemand.

---

### 7. Bericht freigeben

**„Freigeben & Abschließen“** klicken oder `Ctrl + Enter` drücken. Im Freigabe-Dialog Patient, finalen Bericht und Unterzeichner prüfen und bestätigen. Danach lässt sich der Text nicht mehr ändern, nur durch einen Nachtrag ergänzen.

---

## Tipps für Geschwindigkeit

- **Tastenkürzel für Werkzeuge** — `P`, `M`, `Z` statt Toolbar-Klicks
- **Tastenkürzel für Freigabe** — `Ctrl + Enter` öffnet den Freigabe-Dialog

---

## Bei Problemen

| Problem | Lösung |
|---|---|
| ASR startet nicht | Mikrofon-Berechtigung prüfen; siehe [Fehlerbehebung](../doctors/troubleshooting.md) |
| KI liefert keinen Output | Beurteilung manuell schreiben; Administrator informieren |
| Bericht wird nicht gespeichert | Siehe [Fehlerbehebung](../doctors/troubleshooting.md#bericht-wird-nicht-gespeichert) |
| Bild lädt nicht | Text speichern, Seite neu laden; wenn es bleibt, Administrator kontaktieren |
