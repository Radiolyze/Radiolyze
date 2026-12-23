# Prompting: Benutzerkonfiguration und Vorlagen

## Ziel
Admins koennen die Prompts fuer Bildanalyse und Impression ohne Code-Deploy
aendern. Sichere Defaults sind eingebaut.

## So funktioniert es
- Die Prompts stehen auf der Einstellungsseite (`/settings`), mit Laengenpruefung, Vorschau und Zuruecksetzen auf den Default. Lesen koennen sie alle, speichern nur Admins.
- Es gibt vier: `system`, `summary`, `impression` und `comparison`. Die Anweisungen fuer Volumenanalyse und Lokalisierung stehen fest im Code (`inference_clients/volume.py`, `localize.py`); dort gilt nur der System-Prompt mit.
- Beide KI-Buttons der App ("Generieren" und "KI-Analyse") nutzen den Prompt `summary`. `impression` gehoert zu `POST /api/v1/reports/generate-impression`, das die App nur aufruft, wenn die KI-Queue ausfaellt, `comparison` zu `POST /api/v1/inference/comparison`.
- Speichern legt eine neue Version in der Tabelle `prompt_templates` an und macht sie zur aktiven. Aeltere Versionen bleiben. Das Audit-Log haelt `prompt_updated` mit Version und Hash fest, nicht den Text.
- Ein Prompt darf nicht leer oder laenger als `PROMPT_MAX_LENGTH` (4000 Zeichen) sein und nur die erlaubten Platzhalter enthalten: `comparison` erlaubt `current_manifest`, `prior_manifest`, `time_delta_days` und `findings_text`, `summary` und `impression` erlauben `image_manifest` und `findings_text`, `system` keine.
- Worker uebernehmen eine Aenderung innerhalb von `PROMPT_CACHE_TTL` (30 Sekunden).
- Die Metadaten jedes KI-Ergebnisses nennen den Prompt mit Version und Fingerprint.
- Nie Patientendaten in einen Prompt schreiben.

API: `GET /api/v1/prompts`, `GET` und `PUT /api/v1/prompts/{type}`, siehe [API Endpunkte](../api/endpoints.md#prompts).

## Defaults und Umgebungsvariablen
- `PROMPT_CONFIG_ENABLED` schaltet das Bearbeiten ein. `docker-compose.yml` setzt es auf `true`, der Code allein hat den Standard `false`.
- Dann wird der Default-Text beim ersten Gebrauch eines Prompts in die Datenbank geschrieben. Ab da zaehlt die Datenbank: Weder ein neuer Default in `backend/app/prompts.py` noch eine Umgebungsvariable aendert ihn. Zuruecksetzen auf den Default und Speichern uebernimmt den aktuellen.
- Sonst gelten die Defaults. `VLLM_SYSTEM_PROMPT`, `VLLM_IMAGE_SUMMARY_PROMPT`, `VLLM_IMAGE_IMPRESSION_PROMPT` und `VLLM_IMAGE_COMPARISON_PROMPT` ersetzen sie; `docker-compose.yml` reicht sie nicht weiter.

## Vorlage: Optimierte Prompts
Das sind die eingebauten Defaults. Das Backend fuellt die Platzhalter in `{{...}}`.
Der Default fuer `comparison` steht in `backend/app/prompts.py`.

### 1) System Prompt (v1)
```
You are a radiology assistant.
Focus only on visible imaging findings.
Be concise and avoid speculation.
If evidence is insufficient, state the limitation.
Do not include patient identifiers or PHI.
Use the same language as the provided findings text when possible.
```

### 2) Image Summary Prompt (v1)
```
Task: Summarize the imaging findings from the provided images.
If findings text is provided, align with it and correct only obvious conflicts.
If findings text is empty, rely solely on the images.
Output: 1-2 sentences.
Return a JSON object with keys:
- summary (string)
- evidence_indices (array of integers, optional; refer to image manifest indices)
- limitations (string, optional)
Return only valid JSON. No markdown or code fences.

Image manifest:
{{image_manifest}}

Findings (optional):
{{findings_text}}
```

### 3) Impression Prompt (v1)
```
Task: Draft a concise radiology impression based on the images and findings.
Prioritize the most clinically relevant findings.
If uncertain, qualify with "likely" or "cannot exclude".
Output: 1-3 short sentences.
Return a JSON object with keys:
- impression (string)
- comparison (string, optional)
- evidence_indices (array of integers, optional; refer to image manifest indices)
- confidence (string, optional: low|medium|high)
Return only valid JSON. No markdown or code fences.

Image manifest:
{{image_manifest}}

Findings (optional):
{{findings_text}}
```

### 4) Optional: Strict Safety Variant (not built in)
```
You must not infer diagnosis beyond visible imaging evidence.
If no abnormality is visible, state "No acute abnormality identified."
If image quality is limited, state the limitation.
Return only the requested text.
```
