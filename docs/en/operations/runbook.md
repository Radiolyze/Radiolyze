# Operations Runbook

Day-to-day operating procedures for Radiolyze administrators. Keep this page bookmarked.

---

## Starting and Stopping

### Start All Services

```bash
# CPU mode (standard)
docker compose up -d

# GPU mode (NVIDIA)
docker compose -f docker-compose.yml -f docker/compose/gpu.yml --profile gpu up -d

# GPU + Whisper ASR
docker compose -f docker-compose.yml -f docker/compose/gpu.yml -f docker/compose/whisper.yml --profile gpu up -d
```

### Stop All Services (keep data)

```bash
docker compose down
```

### Restart a Single Service

```bash
docker compose restart backend
docker compose restart orthanc
docker compose restart db
docker compose restart vllm-medgemma
```

`restart` does not read changes in `.env`; for those use `docker compose up -d`.

### Full Service Status

```bash
docker compose ps
```

---

## Health Checks

Run all health checks at once. The user is `ORTHANC_USERNAME`, the password `ORTHANC_PASSWORD` from `.env`. With `prod.yml`, use `https://<your address>/api/v1/health` for the backend.

```bash
echo "=== Backend ===" && curl -sf http://localhost:8000/api/v1/health || echo "FAIL"
echo "=== Orthanc ===" && curl -sf -u "orthanc:$ORTHANC_PASSWORD" http://localhost:8042/system | python3 -c "import sys,json; d=json.load(sys.stdin); print('OK -', d.get('DicomAet','?'))" || echo "FAIL"
echo "=== Postgres ===" && docker compose exec db pg_isready -U app || echo "FAIL"
echo "=== Redis ===" && docker compose exec redis redis-cli ping || echo "FAIL"
echo "=== vLLM ===" && curl -sf http://localhost:8002/v1/models || echo "FAIL (no GPU?)"
```

### Expected Healthy State

| Service | Healthy response |
|---|---|
| Backend | `{"status":"ok"}` |
| Orthanc | JSON with `DicomAet` field |
| PostgreSQL | `/var/run/postgresql:5432 - accepting connections` |
| Redis | `PONG` |
| vLLM | JSON with models list |

`{"status":"ok"}` only says that the backend runs. Whether it reaches the other services is on the page `/dashboard`, or in `GET /api/v1/health/detailed` with a login. `error` means not reachable. vLLM and Orthanc also show `degraded` when they work, because the check asks without a login (Orthanc) or at the wrong path (vLLM); use the commands above for them.

---

## Monitoring GPU

```bash
# Real-time GPU utilisation (NVIDIA)
nvidia-smi dmon -s u -d 5    # Refresh every 5 seconds

# Single snapshot
nvidia-smi

# vLLM Prometheus metrics
curl -s http://localhost:8002/metrics | grep -E "^vllm:.*(cache_usage|num_requests)"
```

---

## Viewing Logs

```bash
# All services (last 100 lines)
docker compose logs --tail=100

# Follow a specific service in real time
docker compose logs -f backend
docker compose logs -f vllm-medgemma
docker compose logs -f orthanc

# Search for errors
docker compose logs backend | grep -i error | tail -20

# AI jobs
docker compose logs worker | tail -50

# Dictation: the backend calls the ASR service itself
docker compose logs medasr | tail -50   # or whisper-asr

# Segmentations: following the job, and the calculation itself
docker compose logs worker-segmentation segmenter | tail -50
```

---

## Database Operations

### Connect to PostgreSQL

```bash
docker compose exec db psql -U app app
```

Useful SQL queries:

```sql
-- Count reports
SELECT status, COUNT(*) FROM reports GROUP BY status;

-- Recent audit events
SELECT timestamp, event_type, report_id FROM audit_events
ORDER BY seq DESC LIMIT 20;

-- Check audit log size
SELECT pg_size_pretty(pg_total_relation_size('audit_events'));

-- Recent inference jobs
SELECT queued_at, status, model_version, completed_at - started_at AS duration, error_message
FROM inference_jobs ORDER BY queued_at DESC LIMIT 10;
```

### Manual Backup

```bash
./scripts/backup.sh /backup
```

See [Backup and Recovery](../admin/backup-recovery.md) for the full backup procedure.

---

## Orthanc Operations

### Check Study Count

```bash
curl -s -u "orthanc:$ORTHANC_PASSWORD" http://localhost:8042/statistics \
  | python3 -c "import sys,json; d=json.load(sys.stdin); print(d['CountStudies'], 'studies,', d['CountInstances'], 'instances')"
```

### Access the Orthanc Web UI

Open `http://localhost:8042` in a browser. Login with the configured credentials.

### Manual DICOM Upload

```bash
# Upload a DICOM file
curl -s -u "orthanc:$ORTHANC_PASSWORD" \
  -X POST http://localhost:8042/instances \
  -H "Content-Type: application/dicom" \
  --data-binary @/path/to/study.dcm

# Upload a folder of DICOM files
find /path/to/dicom -name "*.dcm" -exec \
  curl -s -u "orthanc:$ORTHANC_PASSWORD" -X POST http://localhost:8042/instances \
  -H "Content-Type: application/dicom" --data-binary @{} \;
```

---

## Incident Response

Use this checklist when a service is degraded or users report problems.

### Step 1: Identify the Failing Service

```bash
docker compose ps                         # Check container states
docker compose logs --tail=30 backend     # Check for recent errors
docker compose logs --tail=30 orthanc
```

### Step 2: Common Issues and Fixes

| Symptom | Service | Fix |
|---|---|---|
| UI does not load | Frontend | `docker compose logs frontend`; `docker compose restart frontend` |
| Worklist empty | Orthanc / Backend | Check Orthanc health. The proxy also refuses images while the backend is down |
| AI returns errors | vLLM / Worker | `docker compose logs worker vllm-medgemma`; see [GPU Troubleshooting](../admin/gpu-setup.md#troubleshooting) |
| AI jobs stay "queued" | Worker | `docker compose ps worker`; `docker compose restart worker` |
| ASR not transcribing | MedASR / Whisper | `docker compose restart medasr` or `whisper-asr` |
| "Database connection error" | PostgreSQL | `docker compose restart db backend` |
| "Redis connection error" | Redis | `docker compose restart redis worker worker-segmentation` |
| Reports not saving | Backend / DB | Check backend logs; `docker compose restart backend` |

### Step 3: Escalation Path

1. **First response:** Restart the failing service (`docker compose restart <service>`).
2. **If restart does not help:** Check logs for root cause (`docker compose logs <service>`).
3. **If data integrity may be affected:** Stop the service first, then investigate logs before restarting.
4. **If database is corrupted:** Restore from most recent backup. See [Backup and Recovery](../admin/backup-recovery.md).
5. **If GPU driver issue:** Reboot the server; check `nvidia-smi` after reboot before starting services.

### Step 4: After Incident Recovery

- Verify all services are healthy (run the full health check block above)
- Check audit logs for incomplete events during the outage
- Document the incident: cause, time of impact, fix, and affected reports

---

## Scheduled Maintenance

### Before Maintenance

1. Notify radiologists that the system will be unavailable
2. Wait for any in-progress AI jobs and segmentations to complete:
   ```bash
   docker compose exec db psql -U app app -tc \
     "SELECT (SELECT count(*) FROM inference_jobs WHERE status IN ('queued', 'started'))
           + (SELECT count(*) FROM segmentation_jobs WHERE status IN ('queued', 'started'))"
   # Wait until this returns 0. Old jobs whose worker died can stay in the count.
   ```
3. Take a backup before applying changes

### During Maintenance

```bash
# Stop all services cleanly
docker compose down

# Apply changes (image rebuild, config, etc.)

# Restart
docker compose up --build -d
```

### After Maintenance

1. Run the full health check
2. Load a test study and approve one report to verify end-to-end workflow
3. Notify radiologists that service is restored

---

## Routine Operational Checks (Weekly)

| Check | Command |
|---|---|
| Disk space | `df -h /var/lib/docker` |
| Docker volume sizes | `docker system df -v` |
| Backup completeness | `du -sh /backup/radiolyze-*Z \| tail -10`; no `*.partial` left over |
| Jobs that failed for good | `failed-inference` and `failed-segmentation` in `GET /api/v1/metrics` |
| Audit log intact | `GET /api/v1/audit-log/verify` as an admin: `"valid": true` |
| Error rate in logs | `docker compose logs --since 168h backend \| grep -c ERROR` |
| GPU VRAM headroom | `nvidia-smi --query-gpu=memory.used,memory.total --format=csv` |
| Audit log growth | Run the audit log size SQL query (see above) |

---

## Updating Radiolyze

```bash
# Back up first
./scripts/backup.sh /backup

# Pull latest code
git pull origin main

# Rebuild images and restart
docker compose up --build -d

# Verify
docker compose ps
curl http://localhost:8000/api/v1/health
```

The service `migrate` applies database migrations before the backend starts. If the backend does not come up after an update, look there first:

```bash
docker compose logs migrate
```

Notes on individual versions: [Deployment Guide](../admin/deployment.md#updating-radiolyze).

---

## Emergency: Force Stop All Services

```bash
docker compose kill      # Immediate stop (no graceful shutdown)
docker compose rm -f     # Remove containers
docker compose up -d     # Restart
```

Use only if graceful `docker compose down` hangs for more than 60 seconds.
