# Prompting: User Configuration and Templates

## Goal
Admins can change the prompts for image analysis and impression without a code
deployment. Safe defaults are built in.

## How It Works
- The prompts are on the settings page (`/settings`), with length check, preview and reset to the default. Everyone can read them, only admins can save.
- There are four: `system`, `summary`, `impression` and `comparison`. The instructions for volume analysis and for localization are fixed in the code (`inference_clients/volume.py`, `localize.py`); only the system prompt applies there as well.
- Both AI buttons in the app ("Generate" and "AI Analysis") use the `summary` prompt. `impression` belongs to `POST /api/v1/reports/generate-impression`, which the app only calls when the AI queue fails, `comparison` to `POST /api/v1/inference/comparison`.
- Saving creates a new version in the table `prompt_templates` and makes it the active one. Older versions stay. The audit log records `prompt_updated` with version and hash, not the text.
- A prompt must not be empty or longer than `PROMPT_MAX_LENGTH` (4000 characters) and may only contain the placeholders allowed for it. `comparison` allows `current_manifest`, `prior_manifest`, `time_delta_days` and `findings_text`, `summary` and `impression` allow `image_manifest` and `findings_text`, `system` none.
- Workers pick up a change within `PROMPT_CACHE_TTL` (30 seconds).
- The metadata of every AI result names the prompt with version and fingerprint.
- Never put patient data into a prompt.

API: `GET /api/v1/prompts`, `GET` and `PUT /api/v1/prompts/{type}`, see [API Endpoints](../api/endpoints.md#prompts).

## Defaults and Environment Variables
- `PROMPT_CONFIG_ENABLED` turns editing on. `docker-compose.yml` sets it to `true`, the code alone defaults to `false`.
- With it, the default text is written to the database when a prompt is first used. From then on the database counts: neither a new default in `backend/app/prompts.py` nor an environment variable changes it. "Reset to default" and saving takes over the current default.
- Without it, the defaults apply. `VLLM_SYSTEM_PROMPT`, `VLLM_IMAGE_SUMMARY_PROMPT`, `VLLM_IMAGE_IMPRESSION_PROMPT` and `VLLM_IMAGE_COMPARISON_PROMPT` replace them; `docker-compose.yml` does not pass these on.

## Template: Optimized Prompts
These are the built-in defaults. The backend fills in the placeholders in `{{...}}`.
The default for `comparison` is in `backend/app/prompts.py`.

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
