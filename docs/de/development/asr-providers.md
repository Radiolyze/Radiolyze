# ASR-Provider-Leitfaden

Konfiguration, Wechsel und Erweiterung des Spracherkennungs-Providers (ASR) in Radiolyze.

---

## Architektur-Übersicht

Die ASR-Pipeline befindet sich vollständig in `backend/app/asr_providers.py`. Das Backend exponiert eine Funktion — `transcribe_audio()` — die den richtigen Provider anhand von Umgebungsvariablen auswählt und Audio an einen OpenAI-kompatiblen `/v1/audio/transcriptions`-Endpunkt sendet.

```
Frontend-Mikrofon → POST /api/v1/reports/asr-transcript
  → transcribe_audio()
    ├── ASR abgeschaltet → Mock (gibt vorgefertigten Text zurück)
    ├── ASR_PROVIDER=medasr → MedASR-Service (Standard)
    └── ASR_PROVIDER=whisper → Whisper-kompatibler Service
```

Audio wird **ausschließlich im Arbeitsspeicher** verarbeitet. Kein Audio wird auf Disk geschrieben oder in der Datenbank gespeichert, das Transkript ebenso wenig: Es geht an die App zurück und kommt in den Bericht, wenn jemand ihn speichert. Das Audit-Log hält einen SHA-256-Hash des Audios und die Länge des Transkripts fest (`asr_transcription`, nur bei Diktaten zu einem Bericht).

---

## Umgebungsvariablen

Das sind Variablen des Dienstes `backend`. `docker-compose.yml` setzt die `MEDASR_*`-Werte fest und reicht `ASR_*` nicht aus `.env` weiter; Änderungen gehören daher in ein Overlay wie `docker/compose/whisper.yml`. Nur `MEDASR_FALLBACK_TO_MOCK` lässt sich in `.env` setzen. Die Standardwerte unten sind die des Codes; Compose setzt `MEDASR_ENABLED=true` und ein Timeout von 120 Sekunden.

| Variable | Standard | Beschreibung |
|---|---|---|
| `ASR_ENABLED` | *(nicht gesetzt)* | Hauptschalter — überschreibt `MEDASR_ENABLED`, wenn er gesetzt ist |
| `ASR_PROVIDER` | `medasr` | `whisper`, `whisper_http`, `openai` oder `openai_audio` nutzen die `ASR_OPENAI_*`-Variablen; jeder andere Wert bedeutet MedASR |
| `MEDASR_ENABLED` | `false` | Legacy-Schalter (wird verwendet wenn `ASR_ENABLED` nicht gesetzt) |
| `MEDASR_BASE_URL` | `http://medasr:8001` | MedASR-Service-URL |
| `MEDASR_MODEL` | `google/medasr` | Modellname in der Anfrage |
| `MEDASR_REQUEST_TIMEOUT` | `60` | Anfrage-Timeout in Sekunden |
| `MEDASR_API_KEY` | *(keiner)* | Optionaler Bearer-Token für MedASR |
| `MEDASR_FALLBACK_TO_MOCK` | `false` | Bei ASR-Fehler auf Mock-Transkript zurückfallen |
| `ASR_OPENAI_BASE_URL` | *(nutzt MEDASR_BASE_URL)* | Überschreibt Basis-URL für Whisper/OpenAI-kompatiblen Provider |
| `ASR_OPENAI_MODEL` | *(nutzt MEDASR_MODEL)* | Überschreibt Modellname für OpenAI-kompatiblen Provider |
| `ASR_OPENAI_API_KEY` | *(nutzt MEDASR_API_KEY)* | Überschreibt API-Schlüssel |
| `ASR_SEND_LANGUAGE` | `true` | Ob das `language`-Feld in der Anfrage gesendet wird |
| `MEDASR_DEFAULT_CONFIDENCE` | `0.0` | Konfidenz-Score wenn Provider keinen zurückgibt |
| `ASR_MAX_FILE_SIZE` | `26214400` | Größter Upload in Bytes (25 MB); darüber kommt `413` |

---

## Provider: Mock (Standard für Entwicklung)

Ist weder `ASR_ENABLED` noch `MEDASR_ENABLED` gesetzt, etwa wenn das Backend außerhalb von Docker läuft, gibt `transcribe_audio()` ein vorgefertigtes Transkript aus `backend/app/mock_logic.py` zurück. Kein ASR-Service erforderlich.

Mit `docker compose up` allein ist MedASR eingeschaltet, läuft aber nicht: Ein Diktat endet mit einem Fehler. Das GPU- oder das Whisper-Overlay hinzunehmen.

---

## Provider: MedASR (Medizin-optimiertes GPU-ASR)

MedASR ist ein medizinisches Vokabular-optimierter Spracherkennungs-Service mit OpenAI-kompatibler API. Erfordert eine GPU.

```bash
docker compose -f docker-compose.yml -f docker/compose/gpu.yml --profile gpu up --build
```

Der Dienst `medasr` steht mit dem Profil `gpu` in `docker-compose.yml`. Er lauscht im Docker-Netzwerk auf Port 8001 und auf dem Host auf `127.0.0.1:8003`.

**MedASR verifizieren:**

```bash
curl http://localhost:8003/v1/models
docker compose logs medasr --tail=20
```

---

## Provider: Whisper (CPU oder GPU, mehrsprachig)

Faster-Whisper ist ein Open-Source mehrsprachiges ASR-Modell. Unterstützt CPU-Inferenz — ohne GPU nutzbar.

Das Overlay enthält alle Einstellungen des Backends:

```bash
docker compose \
  -f docker-compose.yml \
  -f docker/compose/whisper.yml \
  up --build
```

**Modellauswahl** (in `.env`):

```bash
WHISPER_MODEL=base        # 74M Parameter — schnell
WHISPER_MODEL=small       # 244M — bessere Genauigkeit
WHISPER_MODEL=medium      # 769M — mehrsprachige Qualität
WHISPER_MODEL=large-v3    # 1,5B — beste Genauigkeit
```

---

## Benutzerdefinierten ASR-Provider hinzufügen

Jeder Service, der den OpenAI `/v1/audio/transcriptions`-Endpunkt implementiert, kann verwendet werden:

```yaml
# docker/compose/my-asr.yml
services:
  backend:
    environment:
      ASR_ENABLED: "true"
      ASR_PROVIDER: openai_audio
      ASR_OPENAI_BASE_URL: http://ihr-service:PORT
      ASR_OPENAI_MODEL: ihr-modell-name
      ASR_OPENAI_API_KEY: ${ASR_OPENAI_API_KEY:-}  # falls nötig
```

Damit starten: `docker compose -f docker-compose.yml -f docker/compose/my-asr.yml up -d`

Diktate sind Patientendaten. Nur einen Dienst verwenden, der sie bekommen darf.

Keine Code-Änderungen erforderlich für standard OpenAI-kompatible Provider.

---

## Fallback-Verhalten

Bei ASR-Fehler (Netzwerkfehler, Service nicht verfügbar, Timeout):

1. Warnung mit Fehlerdetails wird geloggt
2. Antwort mit `502`; das Frontend zeigt einen Fehler, der Befund lässt sich weiter tippen

Für Demos ohne ASR-Dienst liefert `MEDASR_FALLBACK_TO_MOCK=true` stattdessen ein vorgefertigtes Transkript. Es ist ein erfundener Befund und darf nie gesetzt sein, wo echte Befunde diktiert werden.

---

## ASR-Integration testen

```bash
# Anmelden
curl -c cookies.txt -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"<passwort>"}' http://localhost:8000/api/v1/auth/login

# Prüfen, ob das Backend den ASR-Dienst erreicht
curl -s -b cookies.txt http://localhost:8000/api/v1/health/detailed | python3 -m json.tool

# ASR-Provider Unit-Tests ausführen
cd backend && python -m pytest tests/test_asr_providers.py -v

# Manueller Audio-Test
curl -b cookies.txt -X POST http://localhost:8000/api/v1/reports/asr-transcript \
  -F "file=@sample.wav" \
  -F "language=de"
```

---

## Verwandte Seiten

- [GPU-Setup](../admin/gpu-setup.md) — NVIDIA/AMD-Voraussetzungen für MedASR
- [Modell-Wechsel-Leitfaden](../research/model-switching.md)
- [Entwicklungssetup](setup.md)
- [Tests](testing.md)
