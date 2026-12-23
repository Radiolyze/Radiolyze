# Workflow Komplexer Fall

**Geeignet für:** CT- und MR-Studien mit mehreren Serien, Läsionsmessung und Vorvergleich

---

## Wann diesen Workflow verwenden

Wenn:

- Die Studie mehrere Serien hat (axial, koronar, sagittal)
- Vorvergleich erforderlich ist (Onkologie-Verlauf, post-therapeutische Beurteilung)
- Läsionsmessung oder Verlaufsdokumentation erforderlich ist
- Klinische Leitlinien referenziert werden sollen (RECIST, RADS-Kriterien)

---

## Schritt für Schritt

### 1. Studie wählen

Studie in der Arbeitsliste anklicken.

**Vor dem Start bestätigen:**

- Richtiger Patient und Untersuchungsdatum
- Erwartete Modalität und Körperregion geladen
- Alle angeforderten Serien verfügbar

---

### 2. Serien navigieren

Die Serienliste in der linken Sidebar zeigt alle Serien der Studie, zum Beispiel:

| Typische CT-Serien | Zweck |
|---|---|
| Axial | Primäre diagnostische Ansicht |
| Koronar | Organbeziehungen, Zwerchfell, Gefäße |
| Sagittal | Wirbelsäule, Retroperitoneum |
| Axial + Kontrastmittel | Phasenspezifisches Enhancement |

**Fensterungs-Presets je nach Region verwenden:**

| Region | Preset |
|---|---|
| Thorax CT — Lungenparenchym | CT Lunge |
| Thorax CT — Mediastinum | CT Weichteil |
| Abdomen | CT Abdomen |
| Knochen | CT Knochen |
| Gehirn | CT Gehirn |

Die Presets sind nur für CT.

---

### 3. MPR-Ansicht aktivieren (falls verfügbar)

Für CT-, MR- und PET-Serien mit mindestens 10 Bildern: Schaltfläche **MPR** über dem Bild klicken.

- Drei Panels erscheinen: Axial · Sagittal · Koronar
- Fadenkreuz in einem Panel bewegen aktualisiert die anderen
- `1`, `2` oder `3` für einzelne Ebene maximieren; `Esc` für Drei-Panel-Ansicht
- MIP (Maximum-Intensitäts-Projektion) mit `M` für Gefäßstudien
- Fensterung mit `Shift` + Linksklick + Ziehen

---

### 4. Läsionen messen

`M` drücken für Messwerkzeug. Messlinie über die Läsion in der axialen Ebene ziehen.

Für RECIST-Messungen:
- **Längsten Durchmesser** der Läsion messen
- **Senkrechten Durchmesser** in derselben Ebene messen
- Maße in den Befund diktieren

Das Werkzeug zeigt die Länge in Millimetern (bei Bildern ohne Pixelabstand in px). Gespeichert wird die Messung nicht: in den Befund schreiben oder mit **Export** in der Toolbar herunterladen.

---

### 5. Voruntersuchungen zum Vergleich laden

**Voruntersuchungen** in der linken Sidebar listet andere Studien mit derselben Patienten-ID im PACS auf, neueste zuerst, mit einem Vorschlag für die passendste. Berücksichtigt werden nur die neuesten 12 Studien eines Patienten.

Über dem Bild **Vergleich aktivieren** klicken:

- Aktuelle Studie links, Voruntersuchung rechts; **Tauschen** wechselt die Seiten
- Voruntersuchung und Serie in der Leiste darüber wählen
- Beide Seiten scrollen zusammen; das Menü **Sync** koppelt auch Zoom, Position und Fensterung

**Vorbefund vergleichen** unten in der rechten Spalte zeigt die Unterschiede zum Text eines früheren Berichts.

**Messungen vergleichen:**
1. Messwerkzeug (`M`) in der aktuellen Studie aktivieren
2. Aktuelle Läsionsgröße messen
3. In der Voruntersuchung dieselbe Läsion messen
4. Veränderung in den Befund diktieren

---

### 6. Befund nach System / Region diktieren

Systematisch in das Panel „Befund“ diktieren. Für Thorax-CT:

> *„Lungen: 1,2 cm Rundherd im rechten Unterlappen (Serie 3, Bild 45), zuvor 0,9 cm am 15.03.2025, entsprechend einer Größenzunahme von 3 mm (33%). Keine neuen Rundherde. Keine Infiltrate. Bilateraler Pleuraerguss, rechts mehr als links, geringes Ausmaß. Herz und Perikard: Herzgröße normal. Mediastinum: Keine Lymphknotenvergrößerung. Knochen: Keine lytischen oder sklerotischen Läsionen."*

Der Befund sollte enthalten:

- Befund mit Lokalisation, Größe und Dichte-/Signalcharakteristik
- Vergleichswerte wenn Voruntersuchung vorhanden
- Unauffällige Befunde explizit benennen

---

### 7. KI-Entwurf anfordern

**„Generieren“** im Panel „Beurteilung“ klicken. Dieser Schritt ist optional.

Die KI bekommt Ihren Befundtext und bis zu 16 Bilder der geöffneten Serie, bei geöffnetem Vergleich auch bis zu 8 Bilder der Voruntersuchung. Sie liefert ein bis zwei Sätze. Klinische Fragestellung und Therapie kennt sie nicht.

**Entwurf immer bearbeiten um:**

- Primärdiagnose zu bestätigen oder korrigieren
- Klinischen Kontext hinzuzufügen
- Empfehlungen im Hausstil zu formulieren

---

### 8. Leitlinien prüfen (falls konfiguriert)

**Leitlinien** (rechte Spalte) ist eine Suche in den Texten, die Ihr Administrator eingetragen hat. Mitgeliefert werden keine. Einen Begriff wie „Fleischner“ eingeben; das Panel wählt Leitlinien nicht nach Studie oder Befund aus und verändert den Bericht nicht.

---

### 9. QA-Prüfung

Die Prüfungen sind dieselben wie bei einfachen Berichten: fehlender oder sehr kurzer Text, eine Erinnerung an die Fleischner-Kriterien, wenn der Befund „Rundherd“ enthält, und die Regeln Ihrer Einrichtung. Messungen, Vergleiche und ob Beurteilung und Befund zusammenpassen, prüfen sie nicht.

Eine fehlgeschlagene Prüfung verhindert die Freigabe. Kritische Befunde müssen bestätigt werden; benachrichtigt wird dadurch niemand.

---

### 10. Freigabe

**„Freigeben & Abschließen“** klicken oder `Ctrl + Enter`. Vollständigen Bericht im Freigabe-Dialog prüfen, dann bestätigen. Danach sind nur noch Nachträge möglich.

---

## Tipps für komplexe Fälle

- **Systematisch navigieren** — modalitätsspezifische Checkliste im Kopf vor dem Diktieren
- **Zuerst messen, dann diktieren** — alle Messungen abschließen, bevor diktiert wird
- **Voruntersuchung vor dem Diktieren laden** — dann liegen die Vergleichswerte bereit
- **Für Läsions-Charakterisierung MPR verwenden** — eine nur axial gemessene Läsion hat möglicherweise einen anderen tatsächlichen Längsdurchmesser koronar oder sagittal

---

## Modalitätsspezifische Hinweise

### CT Thorax
- Lungen- und Mediastinum-Fensterung beide verwenden
- Gefäße: Die 3D-Ansicht hat ein Angiographie-Preset (`4`)

### CT Abdomen/Becken
- Systematisch: Leber → Gallenwege → Pankreas → Milz → Nieren → Nebennieren → Gefäße → Retroperitoneum → Darm → Becken → Knochen
- Kontrastmittelphase für jede Serie notieren

### MR Gehirn
- DWI (akuter Schlaganfall), FLAIR (Marklager, Kortex), T1 (Anatomie, Enhancement), T2 (Ödem) prüfen
- Seitenangabe und Hemisphäre für jeden Befund notieren
