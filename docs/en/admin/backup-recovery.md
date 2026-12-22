# Backup and Recovery

This guide covers backing up a Radiolyze installation, restoring it, and checking that both work.

---

## What has to be backed up

| Component | What it stores | Where |
|---|---|---|
| **PostgreSQL** | Reports, audit events, accounts, model metrics | Volume `postgres-data` (service `db`) |
| **Orthanc** | DICOM studies (pixel data and metadata) | Volume `orthanc-data` (service `orthanc`) |
| **Segmentations** | Masks and 3D models; the database refers to them | Volume `seg-data` (service `backend`) |
| **Configuration** | Credentials and settings | `.env` |

!!! danger "Back up all of it"
    Losing one component makes the system unrecoverable or non-compliant. EU AI Act Art. 12 requires audit logs to be kept; they are in PostgreSQL.

---

## Backing up

```bash
./scripts/backup.sh /backup
```

This writes `/backup/radiolyze-<UTC time>/` with the database dump, both archives, the `.env`, the commit of the code and checksums. The directory gets this name only when everything is complete and has been read back. On any error the script ends with a non-zero exit code and leaves a `.partial` directory.

- **Orthanc is stopped while its files are copied.** Images cannot be opened or received during that time. The rest keeps running.
- `./scripts/backup.sh --db-only /backup` saves the database alone, without interruption, for example every hour.
- The backup contains patient data and credentials. Only its owner can read it. **It is not encrypted**; see the recommendations below.
- Changes to files in the repository, such as compose overlays or a reverse proxy, are not included.

### Every night (cron)

```bash
# root's crontab (crontab -e)
0 2 * * * /opt/radiolyze/scripts/backup.sh /backup >> /var/log/radiolyze-backup.log 2>&1 || echo "Radiolyze backup failed" | mail -s "Backup failed" admin@example.org
```

Replace the `mail` command with whatever alerts you. The script never deletes old backups. Once your retention period is agreed, for example 90 days:

```bash
0 5 * * * find /backup -maxdepth 1 -name 'radiolyze-*Z' -mtime +90 -exec rm -r {} +
```

### With compose overlays

The scripts use the project that a plain `docker compose` in the repository uses. If you start it with `-f` or `--profile`, put that into the `.env`:

```bash
COMPOSE_FILE=docker-compose.yml:docker/compose/gpu.yml
COMPOSE_PROFILES=gpu
```

---

## Recommendations

| Requirement | Recommendation |
|---|---|
| Off-site copy | Copy backups to a separate server or encrypted cloud storage |
| Encryption | Encrypt at rest: `tar cz radiolyze-<time> \| gpg --symmetric > radiolyze-<time>.tar.gz.gpg` |
| Retention | ≥90 days for audit logs; ≥7 years for clinical reports (check local regulations) |
| Access control | Restrict the backup directory to root or a backup account |
| Monitoring | Alert if the exit code is not 0, and if there is no new backup |

---

## Restoring

```bash
./scripts/restore.sh /backup/radiolyze-20260428T020000Z
```

The script checks the checksums, asks for confirmation, stops everything that writes, restores, updates the database schema if the backup is older than the code, and starts the system.

- **The current database is kept** as `<name>_before_<time>`. If the restore fails, it is still in use. Drop it once you have checked the result; `docker compose exec db psql -U app -l app` lists it.
- **DICOM archive and segmentations are replaced.** There is no second copy of the current ones. Make a backup first if they still matter.

### On a new machine

```bash
git clone https://github.com/Radiolyze/Radiolyze.git /opt/radiolyze && cd /opt/radiolyze
git checkout "$(cat /backup/radiolyze-20260428T020000Z/commit)"
cp /backup/radiolyze-20260428T020000Z/env .env
./scripts/restore.sh /backup/radiolyze-20260428T020000Z
```

### Check the result

1. Log in and open a report with images.
2. As an admin, open `GET /api/v1/audit-log/verify`. It has to answer `"valid": true`.

---

## Testing backups

An untested backup is not a backup. `./scripts/tests/backup-restore.sh` proves on every change to the code that the scripts work, with a small database and archive in a compose project of its own. It says nothing about **your** backups.

| Test | Frequency | Procedure |
|---|---|---|
| Restore | Monthly | On a test machine; compare the number of reports and studies, open one study, verify the audit log |
| Full disaster recovery drill | Annually | Everything on fresh hardware, using only the backup |

Log each test with the date, result and responsible person.

---

## Audit Log Retention

Audit logs are in the PostgreSQL table `audit_events`.

- **EU AI Act Article 12** requires logs to be kept for the lifetime of the AI system plus a period set by the Member State.
- **GDPR** requires that personal data is not kept longer than necessary.
- Agree on a retention period with your Data Protection Officer before deleting anything. Deleting events breaks the hash chain, so `verify` reports it.

Export before a deletion:

```bash
docker compose exec -T db psql -U app app \
  -c "\copy (SELECT * FROM audit_events ORDER BY seq) TO STDOUT WITH CSV HEADER" \
  > /archive/audit_export_$(date +%Y%m%d).csv
```

`app` is the default of `POSTGRES_USER` and `POSTGRES_DB`. Store the export where only compliance and admin roles can read it.
