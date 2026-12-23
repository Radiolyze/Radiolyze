# Administrations-Leitfaden

Dieser Abschnitt behandelt Deployment, Konfiguration, Sicherheit, Monitoring und Wartung von Radiolyze
in einer Krankenhausumgebung oder Private Cloud.

---

## Systemanforderungen

### Minimum (Evaluation / CPU-only)

| Komponente | Anforderung |
|---|---|
| CPU | 4 Kerne x86-64 |
| RAM | 8 GB |
| Speicher | 20 GB Stack + Speicher für DICOM-Archiv |
| Betriebssystem | Linux (aktuelle Distribution) |
| Docker | Engine 24.x + Compose v2 Plugin |
| Netzwerk | Ports 80/443 (UI) für Clients erreichbar, 4242 für Modalitäten; siehe [Ports](deployment.md#ports) |

### Empfohlen (Klinisch / GPU KI)

| Komponente | Anforderung |
|---|---|
| CPU | 8+ Kerne |
| RAM | 32 GB |
| GPU | NVIDIA mit ≥16 GB VRAM (z.B. A100, RTX 4090) |
| Speicher | 100+ GB (SSD bevorzugt für DICOM) |
| Betriebssystem | Ubuntu 22.04 LTS |
| Docker | Engine 24.x + Compose v2 + NVIDIA Container Toolkit |

---

## Deployment-Modi

| Modus | Befehl | Anwendungsfall |
|---|---|---|
| CPU only | `docker compose up --build` | Evaluation, Entwicklung |
| NVIDIA GPU | `docker compose -f docker-compose.yml -f docker/compose/gpu.yml --profile gpu up --build` | KI-Inferenz (MedGemma) |
| AMD ROCm | `docker compose -f docker-compose.yml -f docker/compose/gpu.yml -f docker/compose/rocm.yml --profile rocm up --build` | AMD GPU Inferenz |
| Whisper ASR | `docker compose -f docker-compose.yml -f docker/compose/whisper.yml up --build` | Lokales Sprachdiktat |

Diese Befehle starten für die UI den Entwicklungsserver. Für den Zugriff von anderen
Rechnern kommt `docker/compose/prod.yml` hinzu, siehe [Produktion](deployment.md#produktion).

---

## Wichtige Konfiguration (Umgebungsvariablen)

Alle obigen Befehle setzen ein konfiguriertes `.env` voraus:
`docker-compose.yml` deklariert `POSTGRES_PASSWORD`, `ORTHANC_PASSWORD`,
`SEGMENTER_API_KEY`, `JWT_SECRET_KEY` und `ADMIN_PASSWORD` als Pflichtvariablen und startet ohne
sie nicht — damit keine Installation mit Zugangsdaten hochkommt, die in diesem
Repository öffentlich sind. (Für eine lokale Wegwerf-Sandbox genügt
`cp env.dev .env`.)

`env.example` nach `.env` kopieren und anpassen:

```bash
# KI-Modell-Zugang (erforderlich für MedGemma)
HUGGINGFACE_HUB_TOKEN=hf_xxx

# Orthanc-Zugangsdaten. Nie in eine VITE_*-Variable schreiben: Die landen im
# JavaScript, das jeder Besucher erhält.
ORTHANC_USERNAME=orthanc
ORTHANC_PASSWORD=<openssl rand -hex 24>

# API-Proxy-Ziele (lokale Entwicklung ohne Docker)
VITE_API_PROXY_TARGET=http://localhost:8000
VITE_DICOM_WEB_PROXY_TARGET=http://localhost:8042

# KI-Inferenz Frame-Limits
VITE_INFERENCE_MAX_FRAMES_CURRENT=16
VITE_INFERENCE_MAX_FRAMES_PRIOR=8
```

---

## Sicherheit

!!! danger "Vor dem Go-Live wissen"
    - Alle müssen sich anmelden, aber es gibt nur zwei Rollen, `radiologist` und `admin`, und **jeder angemeldete Benutzer kann alle Studien öffnen**.
    - Die Werte in `env.dev` sind öffentlich. `env.example` mit eigenen Secrets verwenden.
    - Ohne `docker/compose/prod.yml` gibt es kein HTTPS.

Schritt für Schritt: [Security-Hardening](security-hardening.md), Hintergrund: [Security-Dokumentation](../operations/security.md)

---

## Quick-Checkliste Produktion (Minimum)

- [ ] **HTTPS** mit [`prod.yml`](deployment.md#produktion)
- [ ] **Eigene Secrets** in `.env` (Orthanc, PostgreSQL, JWT, Segmenter, erster Admin)
- [ ] **Netzwerk**: nur 80/443 für Clients offen, 4242 für die Modalitäten
- [ ] **Backups konfiguriert und Restore getestet**
- [ ] **Audit-Log-Aufbewahrung definiert** (gemäß lokaler Policy)
- [ ] **Monitoring + Alerting** für API-Fehler, Inferenz-Fehler, Disk Usage

Geführte Basis:
- [Deployment-Leitfaden](deployment.md)
- [Security Hardening](security-hardening.md)
- [Backup & Recovery](backup-recovery.md)

---

## Dienst-Health-Checks

| Dienst | Prüfung |
|---|---|
| Frontend | `curl http://localhost:5173` |
| Backend API | `curl http://localhost:8000/api/v1/health` |
| Orthanc | `curl -u "orthanc:$ORTHANC_PASSWORD" http://localhost:8042/system` |
| vLLM (MedGemma) | `curl http://localhost:8002/v1/models` |
| MedASR | `curl http://localhost:8003/health` |
| Whisper | `curl http://localhost:9000/docs` |

Mit `prod.yml` Frontend und Backend über die öffentliche Adresse prüfen
(`https://…/api/v1/health`). Angemeldet zeigt die Seite `/dashboard` alle Dienste.

Alle Dienste auf einmal prüfen:

```bash
docker compose ps
docker compose logs --tail 50
```

---

## DICOM-Integration

### Studien laden

DICOM-Daten an Orthanc senden via:

- **DICOM C-STORE** — Modalität oder PACS konfigurieren, an `<host>:4242` zu senden
- **DICOMweb STOW-RS** — `POST http://<host>:8042/dicom-web/studies` (mit Orthanc-Zugangsdaten)
- **Orthanc Web UI** — per Drag & Drop unter `http://<host>:8042` (mit Orthanc-Zugangsdaten)

Von anderen Rechnern aus braucht das `ORTHANC_DICOM_BIND` oder `ORTHANC_HTTP_BIND`, siehe [Ports](deployment.md#ports).

- **Automatischer Seed** — öffentliche DICOM-Datensätze beim Start, außer in Produktion; `ORTHANC_SEED_MODE` in `.env` wählt sie aus

### Orthanc-Konfiguration

`/etc/orthanc/orthanc.json` wird beim Container-Start aus `orthanc/orthanc.json.template` generiert,
befüllt aus `ORTHANC_USERNAME`/`ORTHANC_PASSWORD`/`ORTHANC_CORS_ORIGIN` in `.env` — siehe
[Security Hardening](security-hardening.md#orthanc). Für Einstellungen über diese drei
Variablen hinaus stattdessen eine eigene Template-Datei einbinden (eine statische Datei
unter `/etc/orthanc/orthanc.json` würde bei jedem Start überschrieben):

```yaml
volumes:
  - ./config/orthanc.json.template:/etc/orthanc/orthanc.json.template
```

---

## Monitoring

Wichtige Metriken:

- **Prometheus-Metriken** (vLLM): `http://localhost:8002/metrics`
- **Zähler als JSON** (Backend): `GET /api/v1/metrics`
- **Drift-Monitoring**: Seite `/monitoring` oder `GET /api/v1/monitoring/drift`
- **Traces**: Jaeger unter `http://localhost:16686`
- **Audit-Events**: `GET /api/v1/audit-log` (Radiologen sehen Events zu Berichten und Studien, Admins alles)

Vollständiges Observability-Setup: [Observability-Leitfaden](../operations/observability.md)

---

## Backup

```bash
./scripts/backup.sh /backup
```

sichert Datenbank, DICOM-Archiv, Segmentierungen und `.env`. Siehe
[Backup und Recovery](backup-recovery.md). Wiederherstellungen mindestens monatlich testen.

---

## Starten und Stoppen

```bash
# Im Hintergrund starten
docker compose up -d

# Stoppen (Daten-Volumes bleiben erhalten)
docker compose down

# Stoppen und Volumes löschen (LÖSCHT ALLE DATEN)
docker compose down -v

# Einzelnen Dienst neu starten
docker compose restart backend
```

---

## Betriebs-Runbook

Für den täglichen Betrieb, Vorfälle und häufige Troubleshooting-Szenarien:
[Betriebs-Runbook](../operations/runbook.md)
