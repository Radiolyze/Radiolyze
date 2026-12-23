# Leitfaden für Radiologen und Ärzte

Dieser Abschnitt behandelt alles, was Sie für die tägliche radiologische Befundung mit Radiolyze benötigen.
Technische Vorkenntnisse sind nicht erforderlich.

![Radiolyze UI (Screenshot)](../../assets/screenshot-radiolyze.png)

---

## Was Sie mit Radiolyze tun können

- **DICOM-Studien öffnen und navigieren** aus der Arbeitsliste
- **Befunde diktieren** mit Spracherkennung (ASR)
- **KI-Entwurf anfordern** für Befund und Beurteilung, aus Ihrem Text und den Bildern
- **Mit Voruntersuchungen vergleichen** in der Split-View mit synchronem Scrolling
- **Berichtsvorlagen anwenden** für konsistente, strukturierte Befundung
- **Bericht freigeben** mit obligatorischem Prüfschritt

---

## Ihre Rolle im KI-Workflow

!!! info "Sie haben immer die Kontrolle"
    Radiolyze KI generiert ausschließlich **Textentwürfe**. Die KI läuft nur, wenn Sie sie starten, und
    ihr Text wird erst Teil des Berichts, wenn Sie ihn speichern. Prüfen Sie ihn vorher. Das System ist als Assistent konzipiert,
    nicht als Ersatz für die ärztliche Beurteilung.

    Wenn Sie mit dem KI-Vorschlag nicht einverstanden sind, bearbeiten oder löschen Sie ihn einfach.

---

## Lernpfad

Wenn Sie neu bei Radiolyze sind, arbeiten Sie diese Themen der Reihe nach durch:

1. **[Fast-Reporting-Workflow](../workflows/fast-report.md)** — der Standard-Workflow für einen Röntgen-Thorax von der Arbeitsliste bis zur Freigabe.
2. **[Komplexer-Fall-Workflow](../workflows/complex-case.md)** — CT/MR-Studien mit Prior-Vergleichen und mehreren Serien.
3. **[Batch-Reporting](../workflows/batch-reporting.md)** — viele Berichte abarbeiten, mit Massenfreigabe.

---

## Ihr erster Bericht (Schritt für Schritt)

1. **Studie auswählen** (linke Arbeitsliste).
2. **Bilder prüfen** im Viewer (Frames/Serien scrollen, Fensterungs-Presets nutzen).
3. **Befund erfassen** (tippen oder diktieren, falls ASR aktiv).
4. **(Optional) KI-Entwurf der Beurteilung generieren** und prüfen.
5. **Speichern.** Die QA-Prüfungen laufen auf dem gespeicherten Text.
6. **Freigeben** zur Finalisierung. Danach sind nur noch Nachträge möglich.

Wenn KI nicht konfiguriert ist (kein GPU-Overlay), können Sie trotzdem normal befunden und freigeben. Die KI-Schaltflächen liefern dann erfundenen Demo-Text, der so gekennzeichnet ist; verwenden Sie ihn nicht.

---

## Der Befundungsbildschirm auf einen Blick

<div class="grid cards" markdown>

-   :material-view-list: **Linke Sidebar**

    Patient, Voruntersuchungen, Serien und die Arbeitsliste (**Warteschlange**), neueste Studien zuerst.

-   :material-monitor: **DICOM-Viewer**

    Bild-Viewer mit Zoom, Verschieben, Fensterung und Messwerkzeug, Vergleich mit Voruntersuchungen und MPR-/3D-Ansichten für CT, MR und PET.

-   :material-text-box-edit: **Rechtes Panel**

    Der Befundungs-Arbeitsbereich: Befund diktieren oder tippen, Beurteilung schreiben, KI-Entwürfe anfordern, QA prüfen, Vorlagen anwenden und den finalen Bericht freigeben.

</div>

---

## Kurzreferenz: Viewer-Tools

| Aktion | Bedienung |
|---|---|
| :material-magnify: Zoomen | Zoom-Werkzeug (`Z`), dann klicken und ziehen |
| :material-cursor-move: Verschieben | Pan-Werkzeug (`P`), dann klicken und ziehen |
| :material-brightness-6: Fensterung | Werkzeug „Fenster/Level“ in der Toolbar, dann klicken und ziehen |
| :material-tune: Fensterungs-Presets | Liste in der Toolbar (CT Weichteil, Lunge, Knochen, Gehirn, Abdomen) |
| :material-arrow-left-right: Serie wechseln | Serienliste in der linken Sidebar |
| :material-layers-triple: Durch Bilder scrollen | Mausrad oder `↑` / `↓` |

---

## Kurzreferenz: Befundungs-Schritte

| Schritt | Was tun |
|---|---|
| :material-numeric-1-circle: Studie wählen | Studie in der linken Arbeitsliste anklicken |
| :material-numeric-2-circle: Bilder prüfen | Serien navigieren, Fensterungs-Presets anwenden |
| :material-numeric-3-circle: Befund diktieren oder tippen | Mikrofon klicken oder „Bearbeiten“ im Panel „Befund“ |
| :material-numeric-4-circle: KI-Beurteilung anfordern (optional) | „Generieren“ klicken |
| :material-numeric-5-circle: KI-Entwurf prüfen | KI-Vorschlag lesen, bearbeiten oder löschen |
| :material-numeric-6-circle: Speichern und prüfen | „Speichern“ klicken; „QA-Prüfungen“ ansehen und kritische Befunde bestätigen |
| :material-numeric-7-circle: Freigeben | „Freigeben & Abschließen“ klicken — der Text lässt sich danach nicht mehr ändern |

---

## Häufige Fragen

**Die KI hat keine Beurteilung generiert. Was ist passiert?**  
„Generieren“ braucht Text im Befund. Ist der KI-Dienst nicht konfiguriert (kein GPU-Overlay), erscheint erfundener Demo-Text, der so gekennzeichnet ist. Ist er konfiguriert, aber nicht erreichbar, erscheint „KI-Generierung fehlgeschlagen“. Wenden Sie sich an Ihren Administrator. Sie können die Beurteilung immer manuell schreiben.

**Sprachdiktat funktioniert nicht.**  
Prüfen Sie, ob der Browser Mikrofon-Berechtigung hat. Das Diktat braucht MedASR (GPU-Overlay) oder Whisper; fragen Sie Ihren Administrator, ob einer der Dienste läuft.

**Ich finde meine Studie nicht.**  
Die Arbeitsliste zeigt zuerst die neuesten 25 Studien. „Ältere laden“ darunter holt weitere. Fehlt die Studie auch dort, fragen Sie Ihren Administrator, ob sie an das Orthanc PACS gesendet wurde.

---

!!! warning "Nur Forschung & Lehre"
    Radiolyze ist **kein Medizinprodukt** und **nicht für klinischen Einsatz oder diagnostische Zwecke** bestimmt.
    Nutzung **ausschließlich für Forschung und Lehre** (nur anonymisierte oder synthetische Daten).

    Siehe: [Disclaimer](../legal/disclaimer.md)

---

Mehr: [Befundungs-Workflow](workflow-befundung.md) · [KI-Leitfaden](ki-grundlagen.md) · [Tastenkürzel](tastenkuerzel.md) · [Fehlerbehebung](troubleshooting.md)
