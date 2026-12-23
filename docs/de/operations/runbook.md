# Betriebs-Runbook

Tägliche Betriebsverfahren für Radiolyze-Administratoren.

---

## Starten und Stoppen

### Alle Dienste starten

```bash
# CPU-Modus (Standard)
docker compose up -d

# GPU-Modus (NVIDIA)
docker compose -f docker-compose.yml -f docker/compose/gpu.yml --profile gpu up -d

# GPU + Whisper ASR
docker compose -f docker-compose.yml -f docker/compose/gpu.yml -f docker/compose/whisper.yml --profile gpu up -d
```

### Alle Dienste stoppen (Daten bleiben erhalten)

```bash
docker compose down
```

### Einzelnen Dienst neu starten

```bash
docker compose restart backend
docker compose restart orthanc
docker compose restart db
docker compose restart vllm-medgemma
```

`restart` liest Änderungen in `.env` nicht ein; dafür `docker compose up -d` verwenden.

### Vollständiger Dienst-Status

```bash
docker compose ps
```

---

## Health Checks

Alle Health Checks auf einmal ausführen. Der Benutzer ist `ORTHANC_USERNAME`, das Passwort `ORTHANC_PASSWORD` aus `.env`. Mit `prod.yml` für das Backend `https://<eigene Adresse>/api/v1/health` verwenden.

```bash
echo "=== Backend ===" && curl -sf http://localhost:8000/api/v1/health || echo "FAIL"
echo "=== Orthanc ===" && curl -sf -u "orthanc:$ORTHANC_PASSWORD" http://localhost:8042/system | python3 -c "import sys,json; d=json.load(sys.stdin); print('OK -', d.get('DicomAet','?'))" || echo "FAIL"
echo "=== Postgres ===" && docker compose exec db pg_isready -U app || echo "FAIL"
echo "=== Redis ===" && docker compose exec redis redis-cli ping || echo "FAIL"
echo "=== vLLM ===" && curl -sf http://localhost:8002/v1/models || echo "FAIL (kein GPU?)"
```

### Erwarteter gesunder Zustand

| Dienst | Gesunde Antwort |
|---|---|
| Backend | `{"status":"ok"}` |
| Orthanc | JSON mit `DicomAet`-Feld |
| PostgreSQL | `/var/run/postgresql:5432 - accepting connections` |
| Redis | `PONG` |
| vLLM | JSON mit Modellliste |

`{"status":"ok"}` sagt nur, dass das Backend läuft. Ob es die anderen Dienste erreicht, zeigt die Seite `/dashboard` oder angemeldet `GET /api/v1/health/detailed`. `error` heißt nicht erreichbar. vLLM und Orthanc zeigen auch dann `degraded`, wenn sie funktionieren, weil die Prüfung ohne Anmeldung (Orthanc) oder am falschen Pfad (vLLM) fragt; für sie die Befehle oben verwenden.

---

## GPU überwachen

```bash
# Echtzeit-GPU-Auslastung (NVIDIA)
nvidia-smi dmon -s u -d 5

# Einzelne Momentaufnahme
nvidia-smi

# vLLM Prometheus-Metriken
curl -s http://localhost:8002/metrics | grep -E "^vllm:.*(cache_usage|num_requests)"
```

---

## Logs anzeigen

```bash
# Alle Dienste (letzte 100 Zeilen)
docker compose logs --tail=100

# Einzelnen Dienst in Echtzeit verfolgen
docker compose logs -f backend
docker compose logs -f vllm-medgemma

# Nach Fehlern suchen
docker compose logs backend | grep -i error | tail -20

# KI-Jobs
docker compose logs worker | tail -50

# Diktat: Das Backend ruft den ASR-Dienst selbst auf
docker compose logs medasr | tail -50   # oder whisper-asr

# Segmentierungen: Verfolgung des Jobs und die Berechnung selbst
docker compose logs worker-segmentation segmenter | tail -50
```

---

## Datenbank-Operationen

### Mit PostgreSQL verbinden

```bash
docker compose exec db psql -U app app
```

Nützliche SQL-Abfragen:

```sql
-- Berichte zählen
SELECT status, COUNT(*) FROM reports GROUP BY status;

-- Aktuelle Audit-Events
SELECT timestamp, event_type, report_id FROM audit_events
ORDER BY seq DESC LIMIT 20;

-- Audit-Log-Größe prüfen
SELECT pg_size_pretty(pg_total_relation_size('audit_events'));

-- Letzte Inferenz-Jobs
SELECT queued_at, status, model_version, completed_at - started_at AS dauer, error_message
FROM inference_jobs ORDER BY queued_at DESC LIMIT 10;
```

### Manuelles Backup

```bash
./scripts/backup.sh /backup
```

Vollständiges Verfahren: [Backup und Recovery](../admin/backup-recovery.md)

---

## Orthanc-Betrieb

### Studienanzahl prüfen

```bash
curl -s -u "orthanc:$ORTHANC_PASSWORD" http://localhost:8042/statistics \
  | python3 -c "import sys,json; d=json.load(sys.stdin); print(d['CountStudies'], 'Studien,', d['CountInstances'], 'Instanzen')"
```

### Orthanc Web-UI

`http://localhost:8042` im Browser öffnen. Mit konfigurierten Zugangsdaten anmelden.

### Manueller DICOM-Upload

```bash
# Eine DICOM-Datei hochladen
curl -s -u "orthanc:$ORTHANC_PASSWORD" \
  -X POST http://localhost:8042/instances \
  -H "Content-Type: application/dicom" \
  --data-binary @/pfad/zur/studie.dcm
```

---

## Incident Response

Diese Checkliste bei Dienstausfall oder Benutzermeldungen verwenden.

### Schritt 1: Fehlerhaften Dienst identifizieren

```bash
docker compose ps
docker compose logs --tail=30 backend
docker compose logs --tail=30 orthanc
```

### Schritt 2: Häufige Probleme und Lösungen

| Symptom | Dienst | Lösung |
|---|---|---|
| UI lädt nicht | Frontend | `docker compose logs frontend`; `docker compose restart frontend` |
| Arbeitsliste leer | Orthanc / Backend | Orthanc Health prüfen. Der Proxy verweigert Bilder auch, solange das Backend nicht läuft |
| KI liefert Fehler | vLLM / Worker | `docker compose logs worker vllm-medgemma`; siehe [GPU-Fehlerbehebung](../admin/gpu-setup.md#fehlerbehebung) |
| KI-Jobs bleiben „in Warteschlange“ | Worker | `docker compose ps worker`; `docker compose restart worker` |
| ASR transkribiert nicht | MedASR / Whisper | `docker compose restart medasr` oder `whisper-asr` |
| „Datenbank-Verbindungsfehler" | PostgreSQL | `docker compose restart db backend` |
| „Redis-Verbindungsfehler" | Redis | `docker compose restart redis worker worker-segmentation` |
| Berichte werden nicht gespeichert | Backend / DB | Backend-Logs prüfen; `docker compose restart backend` |

### Schritt 3: Eskalationspfad

1. **Erste Maßnahme:** Fehlerhaften Dienst neu starten (`docker compose restart <dienst>`).
2. **Wenn Neustart nicht hilft:** Logs auf Ursache prüfen.
3. **Wenn Datenintegrität betroffen:** Dienst zuerst stoppen, Logs prüfen, dann neu starten.
4. **Bei Datenbankkorruption:** Aus aktuellstem Backup wiederherstellen.
5. **Bei GPU-Treiberproblem:** Server neu starten; `nvidia-smi` nach Neustart prüfen.

### Schritt 4: Nach Incident-Recovery

- Alle Dienste auf Gesundheit prüfen
- Audit-Logs auf unvollständige Events während des Ausfalls prüfen
- Incident dokumentieren: Ursache, Ausfallzeit, Lösung, betroffene Berichte

---

## Geplante Wartung

### Vor der Wartung

1. Radiologen über Nicht-Verfügbarkeit informieren
2. Laufende KI-Jobs und Segmentierungen abwarten:
   ```bash
   docker compose exec db psql -U app app -tc \
     "SELECT (SELECT count(*) FROM inference_jobs WHERE status IN ('queued', 'started'))
           + (SELECT count(*) FROM segmentation_jobs WHERE status IN ('queued', 'started'))"
   # Warten bis 0 zurückgegeben wird. Alte Jobs, deren Worker starb, können mitgezählt werden.
   ```
3. Backup vor Änderungen erstellen

### Während der Wartung

```bash
docker compose down
# Änderungen durchführen
docker compose up --build -d
```

### Nach der Wartung

1. Vollständigen Health Check durchführen
2. Teststudie laden und einen Bericht freigeben
3. Radiologen über Wiederherstellung informieren

---

## Wöchentliche Routineprüfungen

| Prüfung | Befehl |
|---|---|
| Festplattenspeicher | `df -h /var/lib/docker` |
| Docker-Volume-Größen | `docker system df -v` |
| Backup-Vollständigkeit | `du -sh /backup/radiolyze-*Z \| tail -10`; kein übrig gebliebenes `*.partial` |
| Endgültig gescheiterte Jobs | `failed-inference` und `failed-segmentation` in `GET /api/v1/metrics` |
| Audit-Log unversehrt | `GET /api/v1/audit-log/verify` als Admin: `"valid": true` |
| Fehlerrate in Logs | `docker compose logs --since 168h backend \| grep -c ERROR` |
| GPU-VRAM-Headroom | `nvidia-smi --query-gpu=memory.used,memory.total --format=csv` |

---

## Radiolyze aktualisieren

```bash
./scripts/backup.sh /backup
git pull origin main
docker compose up --build -d
docker compose ps
curl http://localhost:8000/api/v1/health
```

Der Dienst `migrate` wendet Datenbank-Migrationen an, bevor das Backend startet. Kommt das
Backend nach einem Update nicht hoch, zuerst dort nachsehen: `docker compose logs migrate`.
Hinweise zu einzelnen Versionen: [Deployment-Leitfaden](../admin/deployment.md#aktualisieren).

---

## Notfall: Alle Dienste sofort stoppen

```bash
docker compose kill
docker compose rm -f
docker compose up -d
```

Nur verwenden, wenn `docker compose down` nach 60 Sekunden nicht reagiert.
