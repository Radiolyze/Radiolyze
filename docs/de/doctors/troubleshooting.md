# Fehlerbehebung — Häufige Probleme für Radiologen

Diese Seite behandelt Probleme, die während der Befundungssitzung auftreten können, und was dagegen zu tun ist.
Für Infrastrukturprobleme wenden Sie sich an Ihren IT-Administrator.

---

## Studie nicht gefunden / lädt nicht

**Problem:** Eine Studie fehlt in der Arbeitsliste, oder ein Klick darauf bewirkt nichts.

**Schritte:**
1. Die Arbeitsliste zeigt die neuesten 25 Studien. **Ältere laden** darunter klicken, oder die Seite neu laden (`F5`), wenn die Studie gerade erst gesendet wurde. Beim Neuladen geht ungespeicherter Text verloren.
2. Beim Technologen nachfragen, ob die Studie an das korrekte PACS (Orthanc) gesendet wurde.
3. Den Administrator bitten, im Orthanc Web-UI zu prüfen, ob die Studie angekommen ist.

**Wenn Bilder laden, aber leer oder verzerrt erscheinen:**
- Anderen Browser versuchen (Chrome oder Firefox funktionieren am besten).
- Administrator bitten, die DICOMweb-Verbindung zu prüfen.

---

## Sprachdiktat (ASR) funktioniert nicht

**Problem:** Klick auf das Mikrofon bewirkt nichts, oder nach dem Stoppen der Aufnahme erscheint kein Text. Eine Fehlermeldung zeigt die App dabei nicht.

Während Sie sprechen, erscheint nie Text. Die Aufnahme wird erst nach dem Stoppen transkribiert.

**Der Reihe nach prüfen:**
1. **Browser-Mikrofon-Berechtigung** — Mikrofon-Symbol in der Browser-Adressleiste suchen; klicken und Zugriff erlauben.
2. **Richtiges Mikrofon ausgewählt** — in den OS-Soundeinstellungen prüfen, ob das Diktiermikrofon als Standard-Eingang gesetzt ist.
3. **ASR-Dienst läuft** — Administrator fragen, ob der ASR-Dienst (MedASR oder Whisper) aktiv ist. Ohne ihn erscheint kein Text.
4. **Größe** — Aufnahmen über 25 MB werden abgelehnt. In Abschnitten diktieren.
5. **Sprache** — die gesprochene Sprache unter Einstellungen → **Audio & Diktat** einstellen.

**Schlechte Transkriptionsqualität:**
- In normalem Tempo sprechen — zu schnell oder zu langsam reduziert die Genauigkeit.
- Headset oder Nahbesprechungsmikrofon statt eingebautem Laptop-Mikrofon verwenden.
- Hintergrundgeräusche reduzieren.
- Medizinisches ASR ist auf Standardterminologie optimiert — starke Abkürzungen oder lokalen Jargon vermeiden.

---

## KI generiert keine Beurteilung

**Problem:** Klick auf „Generieren" liefert keine Ausgabe oder eine Fehlermeldung.

| Meldung | Wahrscheinliche Ursache |
|---|---|
| Keine, die Schaltfläche ist ausgegraut | Der Befund ist leer, ein KI-Job läuft, oder der Bericht ist freigegeben |
| „KI-Generierung fehlgeschlagen“ | Der KI-Dienst ist nicht erreichbar, brauchte zu lange oder konnte die Bilder nicht laden |
| „Frame-Analyse fehlgeschlagen“ | Das Bild ist kein Röntgen-Thorax (CR/DX), oder der KI-Dienst ist nicht erreichbar |
| „Zu viele Anfragen. …“ | Mehr als 10 KI-Jobs in einer Minute |
| „Ihr Text wurde nicht ersetzt. …“ | Im Feld stand schon Text. Der Vorschlag steht im Bereich **KI-Analyse** |
| „Demo-Text, kein KI-Ergebnis" | CPU-only-Modus — KI ist deaktiviert, der Text ist erfunden. Er wird auch in leere Felder eingefügt: dort löschen |
| Keine Meldung, Ladekreis dreht sich weiter | Der Job wartet oder läuft. Text speichern, und wenn es zu lange dauert, die Seite neu laden |

**Was tun:**
- Im CPU-Modus oder ohne KI: Beurteilung manuell schreiben.
- Administrator informieren, wenn KI vorher funktioniert hat und gestoppt ist.
- Befundung fortsetzen — KI-Unterstützung ist optional; manuelle Befundung ist immer möglich.

---

## Viewer-Probleme

**Problem:** Bilder erscheinen schwarz, verzerrt oder lassen sich nicht scrollen.

1. **Zuerst auf das Viewer-Panel klicken** — Tastenkürzel wirken nicht, solange der Cursor in einem Textfeld steht.
2. **Ansicht zurücksetzen** — `R` drücken.
3. **Fensterungs-Preset wechseln** — Preset in der Toolbar wählen, wenn das Bild zu dunkel/hell ist. Die Presets sind für CT gemacht.
4. **Studie neu laden** — andere Studie anklicken, dann zur ursprünglichen zurückkehren.
5. **Browser-Hard-Refresh** — `Ctrl + Shift + R` (Chrome/Firefox) zum Cache-Leeren.

**MPR- oder 3D-Ansicht nicht verfügbar:**
- Die Schaltflächen **MPR** und **3D** erscheinen nur bei CT-, MR- und PET-Serien mit mindestens 10 Bildern.
- **3D Modell** gibt es nur für CT, mit mindestens 30 Bildern.

---

## Bericht wird nicht gespeichert

**Problem:** „Freigeben & Abschließen“ ist ausgegraut, oder es erscheint eine Fehlermeldung.

1. **Befund und Beurteilung** — beide brauchen Text.
2. **QA-Prüfungen** — eine fehlgeschlagene Prüfung verhindert die Freigabe, eine Warnung nicht.
3. **Kritische Befunde** — das rote Banner listet sie auf. Jeder muss bestätigt werden. Benachrichtigt wird dadurch niemand; informieren Sie die zuweisende Praxis oder Station selbst.
4. **„Der Bericht wurde inzwischen an anderer Stelle geändert“** — jemand anderes hat den Bericht gespeichert. Fassungen vergleichen und **Meinen Text behalten** oder **Gespeicherten Text übernehmen** wählen.
5. **„Der Bericht ist bereits freigegeben“** — Korrekturen sind nur als Nachtrag möglich.
6. **Netzwerk** — mit `Ctrl + S` testen, ob das Speichern funktioniert.

!!! warning "Ungespeicherter Text steht nur in diesem Browser-Tab"
    Er geht verloren, wenn Sie die Seite neu laden oder schließen oder die Sitzung endet (standardmäßig nach 8 Stunden). **Ungespeicherte Änderungen** über dem Befund weist darauf hin.

---

## Performance: Langsames Laden / lange Wartezeiten

**Problem:** Studien brauchen lange zum Laden, oder der Viewer scrollt langsam.

- **Große Serien:** Bilder werden beim Scrollen geladen, mit einigen davor und danach im Voraus. MPR und 3D brauchen erst die ganze Serie.
- **Browser-Hardware-Beschleunigung:** GPU-Beschleunigung im Browser aktivieren (Chrome: Einstellungen → System → Hardware-Beschleunigung verwenden).
- **Mehrere Tabs:** Nicht benötigte Browser-Tabs schließen, um Arbeitsspeicher freizugeben.
- **Große 3D-Rekonstruktionen:** VRT-Volumes sind GPU-intensiv. Wenn der 3D-Viewer langsam ist, auf MPR-Ansicht wechseln.

---

## Voruntersuchungen erscheinen nicht

**Problem:** Der Bereich „Voruntersuchungen“ ist leer, obwohl frühere Studien bekannt sind.

- Voruntersuchungen werden anhand der Patienten-ID aus dem PACS abgeglichen. Berücksichtigt werden nur die neuesten 12 Studien eines Patienten. Wenn die Patienten-ID sich zwischen Studien unterscheidet (z.B. durch Namensänderung oder ID-Korrektur), schlägt das automatische Matching fehl.
- Administrator bitten zu prüfen, ob Voruntersuchungen in derselben Orthanc-Instanz gespeichert sind.
- Sie können Radiolyze in einem zweiten Browser-Tab öffnen und dort die andere Studie auswählen.

---

## Wann IT/Administrator kontaktieren

Den Administrator kontaktieren bei:

- ASR-Dienst dauerhaft ausgefallen
- KI-Modell nicht verfügbar
- Studien kommen nicht von der Modalität in der Arbeitsliste an
- Authentifizierungs- oder Anmeldeprobleme
- Datenschutzbedenken (PHI in Logs sichtbar, unerwartete Daten)

Bei der Fehlermeldung bitte angeben:
- Zeitpunkt des Problems
- Studien-UID oder Patienten-ID (ohne vollständigen Patientennamen in E-Mails)
- Browser-Name und -Version
- Screenshot der Fehlermeldung
