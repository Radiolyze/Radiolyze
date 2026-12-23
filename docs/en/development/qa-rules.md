# QA Rules Guide

How the QA rule engine works, how to manage rules via the database, and how to add custom rule types.

---

## Overview

The app runs the QA checks on findings and impression after every save and after an AI suggestion, and shows the result before sign-off. The backend runs them again on the saved text when the report is signed.

Always checked, and not configurable: findings and impression are present (`fail`), findings have at least 50 characters (`warn`), and a "Rundherd" is a reminder of the Fleischner criteria (`warn`). The active rules in the `qa_rules` PostgreSQL table are checked in addition. They can make the result stricter, never milder.

**Engine source:** `backend/app/qa_engine.py`  
**Database model:** `backend/app/models.py` (`QARule`)  
**Rule evaluation:** `evaluate_rules()` → returns `(checks, warnings, failures, score)`

---

## Rule Data Model

```python
class QARule(Base):
    id: str           # UUID primary key
    name: str         # Display name shown in UI
    rule_type: str    # Evaluator type (see table below)
    config_json: dict # Type-specific configuration
    is_active: bool   # Toggle without deleting
    severity: str     # "warn" or "fail"
    description: str  # Optional explanation
    created_at: datetime
    updated_at: datetime
```

`severity`:
- `warn` — shows a yellow warning; does not block approval
- `fail` — shows a red error; blocks approval until resolved

---

## Built-in Rule Types

| `rule_type` | What it checks | Required config keys |
|---|---|---|
| `required_keyword` | A specific word or phrase must appear | `keyword`, `target`, `message` |
| `min_length` | Text must be at least N characters | `min_length`, `target`, `message` |
| `max_length` | Text must not exceed N characters | `max_length`, `target`, `message` |
| `regex_match` | Text must match a regex pattern | `pattern`, `target`, `message` |
| `field_present` | Field must not be empty | `target`, `message` |
| `critical_finding` | Keyword triggers a critical finding alert named after the rule. Not a QA check; only via SQL | `keyword` |

**`target` values:**
- `"findings"` — evaluates `findings_text` (default)
- `"impression"` — evaluates `impression_text`

---

## Managing Rules

Admins use the API; there is no user interface yet. Changes are recorded in the audit log. Log in as shown under [Managing user accounts](../admin/deployment.md#managing-user-accounts):

```bash
API=http://localhost:8000/api/v1/qa-rules
curl -b cookies.txt $API

curl -b cookies.txt -H 'Content-Type: application/json' $API -d '{
  "name": "Impression minimum length", "rule_type": "min_length", "severity": "warn",
  "config": {"target": "impression", "min_length": 20, "message": "Impression is very short."}
}'

curl -b cookies.txt -X PATCH -H 'Content-Type: application/json' -d '{"is_active": false}' $API/<id>
curl -b cookies.txt -X DELETE $API/<id>
```

In the API the configuration is called `config` when sending and `config_json` in answers. `critical_finding` cannot be created there.

## Managing Rules via SQL

SQL works, too, but leaves no trace in the audit log.

### List all rules

```sql
SELECT id, name, rule_type, severity, is_active
FROM qa_rules
ORDER BY created_at;
```

### Add a new rule

```sql
INSERT INTO qa_rules (id, name, rule_type, config_json, is_active, severity, description, created_at, updated_at)
VALUES (
  gen_random_uuid()::text,
  'Spinal cord compression',
  'critical_finding',
  '{"keyword": "spinal cord compression"}',
  true,
  'critical',
  'Has to be acknowledged before signing',
  NOW(),
  NOW()
);
```

### Disable a rule without deleting

```sql
UPDATE qa_rules SET is_active = false WHERE name = 'My Rule';
```

### Change severity from warn to fail

```sql
UPDATE qa_rules SET severity = 'fail' WHERE name = 'My Rule';
```

### Delete a rule

```sql
DELETE FROM qa_rules WHERE name = 'My Rule';
```

### Run these via Docker Compose

```bash
docker compose exec db psql -U app app \
  -c "SELECT id, name, rule_type, severity, is_active FROM qa_rules;"
```

---

## Rule Examples

### Minimum impression length

```json
{
  "rule_type": "min_length",
  "name": "Impression minimum length",
  "severity": "warn",
  "config_json": {
    "target": "impression",
    "min_length": 20,
    "message": "Impression is very short. Please verify it is complete."
  }
}
```

### Required section keyword (findings)

```json
{
  "rule_type": "required_keyword",
  "name": "Heart size mentioned",
  "severity": "warn",
  "config_json": {
    "target": "findings",
    "keyword": "heart",
    "case_sensitive": false,
    "message": "Findings do not mention cardiac size. Intentional?"
  }
}
```

### No placeholder text

```json
{
  "rule_type": "regex_match",
  "name": "No placeholder text",
  "severity": "fail",
  "config_json": {
    "target": "impression",
    "pattern": "^(?![\\s\\S]*(\\[placeholder\\]|\\[insert\\]|TODO|FIXME))",
    "case_sensitive": false,
    "message": "Impression contains placeholder text. Remove before approving."
  }
}
```

### Custom critical finding keyword

```json
{
  "rule_type": "critical_finding",
  "name": "Spinal cord compression",
  "severity": "critical",
  "config_json": {
    "keyword": "spinal cord compression"
  }
}
```

---

## Critical Finding Detection

`detect_critical_findings()` in `backend/app/critical_findings.py` looks for findings in the saved findings and impression text that somebody has to know about at once. Always active, each with its common German and English synonyms:

| Finding type (German / English) | Also recognised, for example |
|---|---|
| Spannungspneumothorax / Tension Pneumothorax | |
| Pneumothorax | `PTX`, Hämatopneumothorax |
| Lungenembolie / Pulmonary Embolism | Lungenarterienembolie, `LAE`, saddle embolus |
| Aortendissektion / Aortic Dissection | Typ-A-Dissektion, aortic rupture |
| Intrakranielle Blutung / Intracranial Hemorrhage | Hirnblutung, Subarachnoidalblutung, subdural hematoma, `SAB`, `SAH`, `ICB`, `ICH` |
| Schlaganfall / Stroke | Mediainfarkt, ischämischer Insult, cerebral infarction |
| Perikarderguss / Pericardial Effusion | Herzbeuteltamponade, cardiac tamponade |
| Freie abdominelle Luft / Free Abdominal Air | Pneumoperitoneum, Hohlorganperforation |

**Negation.** "Kein Pneumothorax", "no effusion or pneumothorax" and "Pneumothorax ausgeschlossen" raise no alert. Every doubt does: "nicht auszuschließen", "no large pneumothorax", "keine Zunahme des Pneumothorax". Old and suspected findings count as well. This is a word list, not an understanding of the text: a finding in other words is missed, and `PE` is not recognised because it is ambiguous.

**Alerts.** The text is checked when a report is opened, after every save and again when it is signed. A finding type is reported once per report. An open alert disappears when the corrected text no longer has the finding. A report with an open alert cannot be signed (422). Whoever is logged in acknowledges it. The audit log records `critical_finding_detected`, `critical_finding_withdrawn` and `critical_finding_acknowledged`. **Nobody is notified**: informing the referring physician stays with the radiologist.

Further findings can be added in the `qa_rules` table with `rule_type = "critical_finding"`. They are checked first, with the same negation rules.

---

## Adding a Custom Rule Type

To add an evaluator that is not built in:

1. Open `backend/app/qa_engine.py`
2. Write an evaluator function:

```python
def _eval_no_negation(text: str, config: dict) -> bool:
    """Fail if text contains negation immediately before a required keyword."""
    keyword = config.get("keyword", "")
    negation_pattern = rf"\b(no|not|without|excluding)\s+{re.escape(keyword)}"
    return not re.search(negation_pattern, text, re.IGNORECASE)
```

3. Register it in `_EVALUATORS`:

```python
_EVALUATORS = {
    "required_keyword": _eval_required_keyword,
    "min_length": _eval_min_length,
    # ... existing evaluators ...
    "no_negation": _eval_no_negation,  # add here
}
```

4. Add the type to `valid_types` in `backend/app/api/qa.py`
5. Rebuild the backend container:

```bash
docker compose up --build -d backend
```

6. Create a rule of the new type.

No frontend changes are needed — the UI renders all rule results generically.

---

## QA Score Calculation

The overall QA score is:

```
score = (passed_checks / total_checks) × 100
```

Here only your own rules count. The built-in checks have a score of their own: 92, or 78 with a warning, or 60 with a failure. The lower of the two is the result.

The score is in the answer of the QA check, in the table `qa_results` and as an average on the page `/monitoring`. The report workspace shows the checks, not the score.

---

## Viewing QA Results

```bash
# Last 10 QA results for a specific study
docker compose exec db psql -U app app \
  -c "SELECT r.id, q.status, q.quality_score, q.warnings
      FROM qa_results q JOIN reports r ON r.id = q.report_id
      WHERE r.study_id = 'YOUR-STUDY-ID'
      ORDER BY q.created_at DESC LIMIT 10;"

# QA pass rate overall (last 7 days)
docker compose exec db psql -U app app \
  -c "SELECT status, COUNT(*) FROM qa_results
      WHERE created_at > NOW() - INTERVAL '7 days'
      GROUP BY status;"
```

---

## Related

- [Compliance Checklist](../compliance/checklist.md) — QA as Art. 14 human oversight evidence
- [Risk Management](../compliance/risk-management.md) — QA mitigates R-01 (laterality errors)
- [Observability](../operations/observability.md) — QA metrics in monitoring
- [Development Setup](setup.md) — running the backend locally
