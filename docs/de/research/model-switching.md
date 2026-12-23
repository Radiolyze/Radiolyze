# Modell-Wechsel-Leitfaden

Schritt-für-Schritt-Anleitung zum Ersetzen oder Aktualisieren des KI-Inferenz-Backends in Radiolyze.

---

## Unterstützte Backends

Radiolyze spricht mit dem Inferenz-Backend über eine OpenAI-kompatible Chat-Completions-API.

| Backend | Beschreibung | Anwendungsfall |
|---|---|---|
| **vLLM + MedGemma** | Standard — GPU-beschleunigte lokale Inferenz | GPU-Server |
| **vLLM + anderes Modell** | Beliebiges Vision-Modell von Hugging Face via vLLM | Forschung / Experimente |
| **Anderer OpenAI-kompatibler Server** | Zum Beispiel Ollama | Nur für Text, siehe unten |

!!! danger "Nur vertrauenswürdige Server"
    Das Backend sendet den Befundtext und Links auf die Bilder. **Diese Links enthalten Benutzername und Passwort von Orthanc**, weil der Modell-Server die Bilder selbst abruft. `VLLM_BASE_URL` nie auf einen Cloud-Dienst oder einen anderen Server außerhalb der eigenen Kontrolle richten.

---

## Backend-Konfiguration

Modell und Adresse stehen in den Compose-Dateien, nicht in `.env`:

| Was | Wo | Wert |
|---|---|---|
| Modell | `command` von `vllm-medgemma` | `google/medgemma-1.5-4b-it` |
| Name, unter dem vLLM es anbietet | `--served-model-name` im selben Befehl | `medgemma-radiology` |
| Name, den das Backend anfragt | `VLLM_MODEL_NAME` und `INFERENCE_MODEL_VERSION` von `backend` und `worker` | `medgemma-radiology` |
| Adresse | `VLLM_BASE_URL` von `backend` und `worker` | `http://vllm-medgemma:8000/v1` |
| Schlüssel, falls der Server einen braucht | `VLLM_API_KEY` von `backend` und `worker` | *(keiner)* |

Die beiden Namen müssen übereinstimmen, sonst lehnt vLLM die Anfrage ab. Der Name steht auch als `model_version` im Audit-Log, also einen wählen, der das Modell erkennen lässt.

In `.env` lassen sich `VLLM_TEMPERATURE`, `VLLM_TOP_P`, `VLLM_MAX_TOKENS`, `VLLM_GUIDED_JSON` und `VLLM_SCHEMA_STRICT` setzen.

---

## Auf ein anderes Modell wechseln

Das Modell muss mehrere Bilder pro Anfrage annehmen und einen dafür ausreichenden Kontext haben.

**1.** Bei einem zugangsbeschränkten Modell die Bedingungen auf Hugging Face akzeptieren und `HUGGINGFACE_HUB_TOKEN` in `.env` setzen.

**2.** Ein Overlay schreiben. Es ersetzt den ganzen Befehl, daher die Optionen aus `docker-compose.yml` übernehmen:

```yaml
# docker/compose/my-model.yml
services:
  vllm-medgemma:
    command:
      - serve
      - ihre-org/ihr-modell
      - --host
      - "0.0.0.0"
      - --port
      - "8000"
      - --max-model-len
      - "32768"
      - --max-num-seqs
      - "4"
      - --gpu-memory-utilization
      - "0.90"
      - --served-model-name
      - ihr-modell-v1
  backend:
    environment: &model
      VLLM_MODEL_NAME: ihr-modell-v1
      INFERENCE_MODEL_VERSION: ihr-modell-v1
  worker:
    environment: *model
```

Für mehrere GPUs `--tensor-parallel-size 2` ergänzen.

**3.** Damit starten. `restart` genügt nicht, weil es die neue Konfiguration nicht einliest:

```bash
docker compose -f docker-compose.yml -f docker/compose/gpu.yml -f docker/compose/my-model.yml \
  --profile gpu up -d

docker compose logs -f vllm-medgemma     # bis das Modell geladen ist
curl http://localhost:8002/v1/models
```

**4.** Die Prompts prüfen. Sie sind für MedGemma geschrieben; andere Modelle brauchen eventuell andere Anweisungen. Siehe [Prompting](../development/prompting.md).

---

## Einen anderen Server verwenden

In einem Overlay für `backend` und `worker` `VLLM_ENABLED: "true"`, `VLLM_BASE_URL` (mit `/v1` am Ende) und die beiden Namen setzen. Der Server muss

- die Bilder selbst bei `http://orthanc:8042` abrufen; Server außerhalb des Docker-Netzwerks können das nicht,
- `response_format` mit `json_object` verstehen. Lehnt er das zusätzliche `schema` ab, in `.env` `VLLM_GUIDED_JSON=false` setzen.

Ollama nimmt Bilder nur eingebettet in die Anfrage an. Es antwortet daher, wenn ein Befundtext ohne Bilder gesendet wird, und bei Volumen, deren Schichten eingebettet sind, aber nicht auf die KI-Buttons der App, die Links auf die Bilder senden.

---

## Das neue Modell testen

```bash
API=http://localhost:8000/api/v1
curl -c cookies.txt -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"<passwort>"}' $API/auth/login

curl -b cookies.txt -H 'Content-Type: application/json' \
  -d '{"findings_text":"2,3 cm Rundherd im rechten Oberlappen. Kein Erguss."}' $API/inference/queue
curl -b cookies.txt $API/inference/status/<job_id>
```

Danach „KI-Analyse“ an einer Studie in der App. Prüfen:

- Der Text ist kohärent und enthält keine erfundenen Befunde
- `json_schema_valid` in `result.metadata` ist `true`
- Die Evidenzbilder sind plausibel
- `model_version` ist der neue Name

```bash
docker compose exec db psql -U app app -c \
  "SELECT queued_at, status, model_version, completed_at - started_at AS dauer, error_message
   FROM inference_jobs ORDER BY queued_at DESC LIMIT 5"
```

Bevor das Modell für mehr als Experimente dient, die [Validierung](validation.md) wiederholen.

---

## Nach dem Wechsel: Drift-Monitoring

Die Seite `/monitoring` vergleicht die letzten Tage mit denen davor: Fehlerrate der KI-Jobs, QA-Pass-Rate und -Score. Mehr Fehler deuten auf ein Problem mit Prompt, Format oder Speicher. Medizinische Qualität ist dort nicht zu sehen.

```bash
docker compose exec db psql -U app app -c \
  "SELECT queued_at, error_message FROM inference_jobs WHERE status = 'failed' ORDER BY queued_at DESC LIMIT 20"
```

---

## Vorheriges Modell wiederherstellen

Ohne das Overlay neu starten:

```bash
docker compose -f docker-compose.yml -f docker/compose/gpu.yml --profile gpu up -d
curl http://localhost:8002/v1/models
```

Die Ergebnisse des anderen Modells behalten dessen Namen.

---

## Verwandte Seiten

- [MedGemma-Tiefeneinblick](medgemma.md) — Konfiguration und strukturierte Ausgabe
- [Validierungsleitfaden](validation.md) — neues Modell nach Wechsel benchmarken
- [GPU-Setup](../admin/gpu-setup.md) — Hardware-Anforderungen
- [Audit Logging](../compliance/audit-logging.md) — Modellversions-Rückverfolgbarkeit
