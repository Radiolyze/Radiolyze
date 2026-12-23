# Audit Logging

## Ziel

Audit Logs dokumentieren KI-Jobs, Aenderungen an Berichten, Freigaben und Aenderungen an Konten.

## Ist-Stand (Repo)

- Audit Events werden in der PostgreSQL-Tabelle `audit_events` gespeichert (`backend/app/audit.py`) und via `GET /api/v1/audit-log` gelesen
- Radiologen sehen die Events zu Berichten und Studien, Admins alle
- Felder aktuell: `seq`, `event_type`, `actor_id`, `report_id`, `study_id`, `timestamp`, `metadata`, `prev_hash`, `event_hash`
- Jedes Event traegt den Hash des vorherigen. `GET /api/v1/audit-log/verify` (nur Admins) rechnet die Kette nach und nennt Events, die geaendert wurden oder auf eine Luecke folgen. Von selbst laeuft diese Pruefung nicht, und Aenderungen in der Datenbank verhindert sie nicht. Fehlende Events am Ende oder eine komplett neu berechnete Kette fallen nur im Vergleich mit einem Export oder Backup auf
- Events werden im API Layer und Worker erzeugt (Queue + Inference). Ein Client kann nur melden, dass ein Bericht geoeffnet wurde
- Akteur ist der angemeldete Benutzer, nie ein Name aus der Anfrage. `system` steht fuer das, was von selbst passiert, etwa Drift-Monitoring
- Aeltere Events koennen `system`, `current-user` oder einen vom Client gewaehlten Namen tragen
- Metadata enthaelt `source` (`api`, `worker`, `client`, `scheduler`)
- Input-Hash/Model-Version/Output-Summary sind fuer Inference, Impression, QA und ASR hinterlegt
  (ASR nutzt Audio-Hash + Laengen-Output, keine Transkripte)
- Die Output-Summary von KI-Jobs sind die ersten 240 Zeichen des KI-Textes. Auf PHI geprueft wird sie nicht
- Die Texte selbst stehen nicht im Log: fruehere Fassungen eines Berichts in `report_revisions`, KI-Texte in `inference_jobs`

## Felder von KI-, QA- und ASR-Events

- Event Type (z.B. "asr_transcription", "report_approved")
- Actor ID (User oder "system")
- Report ID + Study ID
- Timestamp (UTC)
- Model Version (bei regelbasierten Checks: `qa-rules-v2`)
- Input Hash (kein PHI, z.B. Findings/Impression oder Audio-Blob)
- Output Summary (gekuerzt)
- Source

## Logging Punkte

1. Report Creation
2. Report Opened
3. ASR Completed
4. MedGemma Inference (queued/started/completed/failed)
   - 2D `inference_*` (einzelne Frames)
   - `inference_volume_*` (3D-Volumen)
   - `inference_comparison_*` (Vergleich mit einer Voruntersuchung)
   - `inference_localize_rejected_modality` (Lokalisierung abgelehnt, weil die Serie kein Roentgen-Thorax ist)
5. QA Check
6. Radiologist Edit/Save
7. Report Finalized/Approved, Nachtraege, Exporte
8. Logins (auch abgelehnte), Logouts, Konten und Passwoerter
9. Annotationen: angelegt, geaendert, verifiziert, geloescht
10. Trainingsdaten-Exporte und Manifeste, mit den enthaltenen Studien
11. Aenderungen an QA-Regeln und Prompts
12. Kritische Befunde: erkannt, zurueckgezogen, bestaetigt
13. Segmentierungen, Zweitmeinungen, Drift-Snapshots und Drift-Warnungen

Nicht protokolliert: Aenderungen an Templates und Guidelines.

## Beispiel

```json
{
  "event_type": "qa_check_run",
  "actor_id": "5b1f7c1e-…",
  "study_id": "st-123",
  "report_id": "r-123",
  "metadata": {
    "model_version": "qa-rules-v2",
    "source": "api",
    "status": "warn",
    "quality_score": 78.0,
    "input_hash": "9f2c…"
  },
  "timestamp": "2026-01-20T10:12:00Z"
}
```
