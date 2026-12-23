# QA-Regeln-Leitfaden

Funktionsweise der QA-Rule-Engine, Verwaltung von Regeln über die Datenbank und Hinzufügen eigener Regeltypen.

---

## Übersicht

Die QA-Engine läuft automatisch bei jeder Berichtsspeicherung. Sie prüft Befundtext und Impressionstext. Ergebnisse werden vor der Freigabe inline in der Befundungs-UI angezeigt.

Immer geprüft und nicht abschaltbar: Befund und Beurteilung sind vorhanden (`fail`), der Befund hat mindestens 50 Zeichen (`warn`), und ein „Rundherd“ erinnert an die Fleischner-Kriterien (`warn`). Die aktiven Regeln aus der PostgreSQL-Tabelle `qa_rules` kommen hinzu. Sie können das Ergebnis strenger machen, nie milder.

**Engine-Quelle:** `backend/app/qa_engine.py`  
**Datenbankmodell:** `backend/app/models.py` (`QARule`)

---

## Regel-Datenmodell

```python
class QARule(Base):
    id: str           # UUID Primärschlüssel
    name: str         # Anzeigename in der UI
    rule_type: str    # Evaluator-Typ (siehe Tabelle)
    config_json: dict # Typenspezifische Konfiguration
    is_active: bool   # Ein-/Ausschalten ohne Löschen
    severity: str     # "warn" oder "fail"
    description: str  # Optionale Erklärung
```

`severity`:
- `warn` — zeigt gelbe Warnung; blockiert Freigabe nicht
- `fail` — zeigt roten Fehler; blockiert Freigabe bis behoben

---

## Eingebaute Regeltypen

| `rule_type` | Was geprüft wird | Pflicht-Config-Schlüssel |
|---|---|---|
| `required_keyword` | Bestimmtes Wort/Phrase muss vorhanden sein | `keyword`, `target`, `message` |
| `min_length` | Text muss mindestens N Zeichen haben | `min_length`, `target`, `message` |
| `max_length` | Text darf N Zeichen nicht überschreiten | `max_length`, `target`, `message` |
| `regex_match` | Text muss Regex-Muster entsprechen | `pattern`, `target`, `message` |
| `field_present` | Feld darf nicht leer sein | `target`, `message` |
| `critical_finding` | Keyword löst eine Warnung mit dem Namen der Regel aus | `keyword` |

**`target`-Werte:** `"findings"` oder `"impression"`

---

## Regeln über SQL verwalten

### Alle aktiven Regeln auflisten

```sql
SELECT id, name, rule_type, severity, is_active
FROM qa_rules ORDER BY created_at;
```

### Neue Regel hinzufügen

```sql
INSERT INTO qa_rules (id, name, rule_type, config_json, is_active, severity, description, created_at)
VALUES (
  gen_random_uuid()::text,
  'Impression muss vorhanden sein',
  'field_present',
  '{"target": "impression", "message": "Impression-Feld ist leer. Bitte vor Freigabe ausfüllen."}',
  true,
  'fail',
  'Stellt sicher, dass Impression nicht leer bleibt',
  NOW()::text
);
```

### Regel deaktivieren ohne Löschen

```sql
UPDATE qa_rules SET is_active = false WHERE name = 'Meine Regel';
```

### Via Docker Compose ausführen

```bash
docker compose exec db psql -U app app \
  -c "SELECT id, name, rule_type, severity, is_active FROM qa_rules;"
```

---

## Regelbeispiele

### Mindest-Impressionslänge

```json
{
  "rule_type": "min_length",
  "severity": "warn",
  "config_json": {
    "target": "impression",
    "min_length": 20,
    "message": "Impression ist sehr kurz. Bitte prüfen ob vollständig."
  }
}
```

### Kein Platzhaltertext

```json
{
  "rule_type": "regex_match",
  "severity": "fail",
  "config_json": {
    "target": "impression",
    "pattern": "^(?![\\s\\S]*(\\[Platzhalter\\]|TODO|FIXME))",
    "case_sensitive": false,
    "message": "Impression enthält Platzhaltertext. Vor Freigabe entfernen."
  }
}
```

---

## Kritische Befunde

`detect_critical_findings()` in `backend/app/critical_findings.py` sucht im gespeicherten Befund- und Beurteilungstext nach Befunden, von denen sofort jemand wissen muss. Immer aktiv, jeweils mit den gängigen deutschen und englischen Synonymen:

| Befundtyp (deutsch / englisch) | Wird auch erkannt, zum Beispiel |
|---|---|
| Spannungspneumothorax / Tension Pneumothorax | |
| Pneumothorax | `PTX`, Hämatopneumothorax |
| Lungenembolie / Pulmonary Embolism | Lungenarterienembolie, `LAE`, saddle embolus |
| Aortendissektion / Aortic Dissection | Typ-A-Dissektion, aortic rupture |
| Intrakranielle Blutung / Intracranial Hemorrhage | Hirnblutung, Subarachnoidalblutung, subdural hematoma, `SAB`, `SAH`, `ICB`, `ICH` |
| Schlaganfall / Stroke | Mediainfarkt, ischämischer Insult, cerebral infarction |
| Perikarderguss / Pericardial Effusion | Herzbeuteltamponade, cardiac tamponade |
| Freie abdominelle Luft / Free Abdominal Air | Pneumoperitoneum, Hohlorganperforation |

**Verneinung.** „Kein Pneumothorax“, „no effusion or pneumothorax“ und „Pneumothorax ausgeschlossen“ lösen keine Warnung aus. Jeder Zweifel schon: „nicht auszuschließen“, „kein großer Pneumothorax“, „keine Zunahme des Pneumothorax“. Auch alte und vermutete Befunde zählen. Das ist eine Wortliste, kein Textverständnis: Ein anders formulierter Befund wird übersehen, und `PE` wird nicht erkannt, weil es mehrdeutig ist.

**Warnungen.** Geprüft wird beim Öffnen eines Berichts, nach jedem Speichern und noch einmal beim Unterschreiben. Ein Befundtyp wird pro Bericht einmal gemeldet. Eine offene Warnung verschwindet, wenn der korrigierte Text den Befund nicht mehr enthält. Ein Bericht mit offener Warnung kann nicht unterschrieben werden (422). Bestätigt wird als angemeldete Person. Das Audit-Log hält `critical_finding_detected`, `critical_finding_withdrawn` und `critical_finding_acknowledged` fest. **Es wird niemand benachrichtigt**: Die zuweisende Praxis oder Station zu informieren bleibt Aufgabe der befundenden Person.

Weitere Befunde lassen sich in der Tabelle `qa_rules` mit `rule_type = "critical_finding"` ergänzen. Sie werden zuerst geprüft, mit denselben Regeln für Verneinungen.

---

## Eigenen Regeltyp hinzufügen

1. Evaluator-Funktion in `backend/app/qa_engine.py` schreiben
2. In `_EVALUATORS`-Dict registrieren
3. Backend-Container neu bauen: `docker compose build backend && docker compose restart backend`
4. Regel via SQL mit neuem Typ einfügen

Keine Frontend-Änderungen erforderlich — die UI rendert alle Regelergebnisse generisch.

---

## QA-Score-Berechnung

```
Score = (bestandene_Prüfungen / gesamt_Prüfungen) × 100
```

Hier zählen nur die eigenen Regeln. Die eingebauten Prüfungen haben eigene Werte: 92, mit Warnung 78, mit Fehler 60. Angezeigt wird der niedrigere von beiden.

- ≥ 90: grün
- 70–89: gelb
- < 70: rot

---

## QA-Ergebnisse einsehen

```bash
# QA-Pass-Rate (letzte 7 Tage)
docker compose exec db psql -U app app \
  -c "SELECT status, COUNT(*) FROM qa_results
      WHERE created_at > NOW() - INTERVAL '7 days'
      GROUP BY status;"
```

---

## Verwandte Seiten

- [Compliance-Checkliste](../compliance/checklist.md)
- [Risikomanagement](../compliance/risk-management.md)
- [Observability](../operations/observability.md)
- [Entwicklungssetup](setup.md)
