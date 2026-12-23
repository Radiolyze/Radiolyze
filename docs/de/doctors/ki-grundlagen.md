# KI in Radiolyze — Was jeder Radiologe wissen sollte

Diese Seite erklärt, wie die KI funktioniert, was sie kann und nicht kann, und wie man sicher mit ihr arbeitet.
Technische Vorkenntnisse sind nicht erforderlich.

---

## Was die KI tut

Radiolyze verwendet ein KI-Modell namens **MedGemma** — ein Sprachmodell von Google, das unter anderem mit medizinischen Bildern und Texten trainiert wurde. Sie läuft nur, wenn Sie sie starten:

| Schaltfläche | Was die KI bekommt | Was sie liefert |
|---|---|---|
| **Generieren** (Panel „Beurteilung“) | Ihren Befundtext und eine Auswahl der Bilder aus der geöffneten Serie | Ein bis zwei Sätze für die Beurteilung |
| **KI-Analyse** (Panel „Befund“) | Nur die Bilder | Denselben Text für Befund und Beurteilung |
| **Frame analysieren** (Viewer-Toolbar) | Das aktuelle Bild | Rahmen um auffällige Regionen. Nur Röntgen-Thorax (CR/DX) |

Standardmäßig umfasst die Auswahl bis zu 16 Bilder. Ist der Vergleich mit einer Voruntersuchung geöffnet, kommen bis zu 8 Bilder daraus hinzu. Der Schalter **Alle Frames verwenden** sendet alle.

Die KI hat **keinen Zugang** zum Krankenhausinformationssystem, zur Patientenanamnese, zu Laborwerten oder klinischen Notizen.

---

## Was die KI ausgibt

| Output | Was es ist | Wo es erscheint |
|---|---|---|
| **Text** | Ein bis zwei Sätze | Im leeren Feld als ungespeicherter Text und im Bereich **KI-Analyse** über der Beurteilung. Vorhandener Text wird nicht ersetzt |
| **Evidenz** | Die Bilder, auf die sich die KI bezieht, oder alle gesendeten Bilder | KI-Analyse; ein Klick führt zum Bild |
| **Modell und Prompts** | Der konfigurierte Name des Modells, Name und Version der Prompts | KI-Analyse |
| **Konfidenz** | Nicht verwertbar, siehe unten | KI-Analyse |

---

## Konfidenz-Level verstehen

Das Modell liefert keinen Prozentwert. Die Zahl hinter **Konfidenz** ist ein vom Administrator eingestellter Standardwert, ohne Änderung 0%. Der Prozentwert bei Demo-Text ist zufällig.

!!! warning "Konfidenz ignorieren"
    Die Zahl sagt nichts über das Ergebnis aus. Prüfen Sie jeden Text mit derselben Sorgfalt.

---

## Was die KI gut kann

Wie gut die Vorschläge in Radiolyze sind, hat niemand gemessen. Googles eigene Testergebnisse stehen in der [Model Card](../compliance/model-card-medgemma.md); danach wurde das Modell vor allem mit einzelnen Bildern evaluiert.

---

## Was die KI nicht kann

| Einschränkung | Warum das wichtig ist |
|---|---|
| **Kein Zugang zur Anamnese** | KI kennt keine Vordiagnosen, Allergien oder klinische Fragestellung |
| **Kein Abgleich mit Laborwerten** | KI kann Bildgebung nicht im Kontext erhöhter Troponin-Werte etc. interpretieren |
| **Begrenzte Performance bei seltenen Befunden** | Ungewöhnliche Pathologien können übersehen oder falsch benannt werden |
| **Kein echtes 3D-Verständnis** | KI erhält eine Auswahl einzelner Bilder, nicht den vollständigen Volumendatensatz |
| **Vor allem auf Englisch evaluiert** | Sie soll in der Sprache Ihres Befunds antworten; das gelingt nicht immer |
| **Populationsbias** | Modell wurde auf spezifischen Datensätzen trainiert; Performance variiert nach Patientendemographie |

---

## KI-Vorschläge sicher verwenden

### Den vollständigen Entwurf immer lesen

Geben Sie niemals eine Beurteilung frei, die Sie nicht Wort für Wort gelesen haben. KI-Text kann autoritativ klingen, während er falsch ist.

### Befunde mit Bildern vergleichen

Für jeden im KI-Entwurf genannten Befund: lokalisieren Sie ihn in den Bildern. Wenn Sie ihn nicht sehen können, entfernen Sie ihn aus der Beurteilung.

### Auf Seitenangaben achten

Links/Rechts-Fehler sind ein bekanntes KI-Versagensmuster. Verifizieren Sie jede genannte Seite.

### Korrigieren, nicht anhängen

Wenn der KI-Entwurf einen Fehler enthält, beheben Sie ihn — fügen Sie keine Korrekturnotiz am Ende hinzu. Der final signierte Bericht muss als Ihre eigene professionelle Aussage lesbar sein.

### Klinischen Kontext ergänzen, den die KI nicht kennt

Fügen Sie Informationen hinzu, die die KI nicht wissen kann: „Im Kontext von neu aufgetretenem Fieber und erhöhtem CRP…", „Im Vergleich zum post-operativen Ausgangsbefund…", „Die klinische Fragestellung war…"

---

## KI-Korrekturen dokumentieren

Wenn Sie einen KI-Vorschlag korrigieren oder ablehnen:

- **Bearbeiten** klicken, den Text ändern oder löschen und speichern.
- Keine weitere Aktion erforderlich. Der Text der KI bleibt beim Job gespeichert, frühere gespeicherte Fassungen des Berichts bleiben erhalten, und der Audit-Trail hält fest, wer gespeichert und wer unterschrieben hat.

Dem Bericht selbst ist nicht anzusehen, welche Teile von der KI stammen.

---

## Wer ist für den Bericht verantwortlich?

**Sie.** Der Radiologe, der „Freigeben & Abschließen“ klickt, ist für den gesamten Inhalt des signierten Berichts verantwortlich. Die KI ist ein Werkzeug zur Unterstützung beim Entwurf; sie kann keine klinische oder rechtliche Verantwortung tragen.

Dieses Prinzip spiegelt sich im Design von Radiolyze wider:

- Freigabe ist immer manuell und erfordert Ihre ausdrückliche Aktion.
- KI-Text ist ungespeichert, bis Sie ihn speichern.
- Unterschreiben können Sie nur einen Bericht, dessen aktuelle Fassung Sie geöffnet haben.
- Der Audit-Trail zeichnet Ihre Identität und den Zeitpunkt der Unterschrift auf, und zu jedem KI-Job den Namen des Modells.

---

## Was tun, wenn KI-Output systematisch falsch ist?

Wenn Sie bemerken, dass die KI bei Ihren Institutionsstudien konsistent denselben Fehlertyp macht:

1. Das Muster dokumentieren (welcher Fehlertyp, bei welcher Modalität/Präsentation).
2. An Ihren Administrator und das Radiolyze-Projekt via [GitHub Issue](https://github.com/radiolyze/radiolyze/issues) melden.
3. In der Zwischenzeit KI-Output für dieses Muster als unzuverlässig behandeln und manuell befunden.

---

## Kurzreferenz

| Situation | Was tun |
|---|---|
| KI-Entwurf sieht korrekt aus | Jeden Satz lesen, dann freigeben |
| KI-Entwurf hat einen Fehler | Den spezifischen Fehler korrigieren, dann freigeben |
| KI-Entwurf ist vollständig falsch | Feld löschen, Beurteilung manuell schreiben |
| KI liefert keine Ausgabe | Mit Administrator klären; manuell befunden |
| „Demo-Text, kein KI-Ergebnis“ | Es ist keine KI konfiguriert. Text aus den Feldern löschen |
| Befund auf Bildern nicht sichtbar | Aus der Beurteilung entfernen |
| Seitenangabe erscheint falsch | Sorgfältig in Bildern verifizieren vor der Übernahme |
