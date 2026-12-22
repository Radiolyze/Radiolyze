#!/usr/bin/env bash
# Restore a backup made by scripts/backup.sh.
#
#   ./scripts/restore.sh [--yes] <backup directory>
#
# Replaces the data of the installation in this repository. The database is
# restored next to the current one and swapped in once that worked; the previous
# one stays as "<name>_before_<time>" until you drop it. DICOM archive and
# segmentations are replaced, there is no second copy of them.
#
# A .env has to be in place first. The one from the backup is <backup>/env.
set -euo pipefail

YES=false
if [ "${1:-}" = "--yes" ]; then
  YES=true
  shift
fi
if [ $# -ne 1 ] || [ ! -f "$1/SHA256SUMS" ]; then
  echo "Usage: $0 [--yes] <backup directory>" >&2
  exit 2
fi

BACKUP="$(cd "$1" && pwd)"
cd "$(dirname "$0")/.."

echo "Checking $BACKUP ..."
(cd "$BACKUP" && sha256sum --check --quiet SHA256SUMS)

if [ "$YES" = false ]; then
  echo "This replaces the data of the compose project '$(docker compose config --format json | sed -n 's/^  "name": "\(.*\)",$/\1/p')'."
  read -r -p "Type 'restore' to go on: " answer
  if [ "$answer" != restore ]; then
    echo "Nothing was changed."
    exit 1
  fi
fi

write_volume() { # <service> <path> <archive>
  # shellcheck disable=SC2016
  docker compose run --rm --no-deps -T --user 0 --entrypoint sh "$1" \
    -c 'find "$0" -mindepth 1 -delete && tar -xzf - -C "$0"' "$2" < "$3"
}

# Everything that writes. Stopped containers stay stopped if a step fails.
docker compose stop backend worker worker-segmentation segmenter orthanc
docker compose up -d --wait db

# SQL from stdin, against the maintenance database unless told otherwise.
sql() { # [<psql option>...]
  # shellcheck disable=SC2016
  docker compose exec -T db sh -c \
    'psql -v ON_ERROR_STOP=1 -v db="$POSTGRES_DB" -qAt -U "$POSTGRES_USER" "${@:-postgres}"' - "$@"
}

echo "Database ..."
sql << 'SQL'
SELECT format('DROP DATABASE IF EXISTS %I', :'db' || '_restore') \gexec
SELECT format('CREATE DATABASE %I', :'db' || '_restore') \gexec
SQL
# shellcheck disable=SC2016
docker compose exec -T db sh -c \
  'pg_restore --exit-on-error --no-owner -U "$POSTGRES_USER" -d "${POSTGRES_DB}_restore"' \
  < "$BACKUP/database.dump"
sql -v stamp="$(date -u +%Y%m%d_%H%M%S)" postgres << 'SQL'
SELECT count(pg_terminate_backend(pid)) FROM pg_stat_activity WHERE datname = :'db' \g /dev/null
SELECT format('ALTER DATABASE %I RENAME TO %I', :'db', :'db' || '_before_' || :'stamp') \gexec
SELECT format('ALTER DATABASE %I RENAME TO %I', :'db' || '_restore', :'db') \gexec
SQL

if [ -f "$BACKUP/orthanc.tar.gz" ]; then
  echo "DICOM archive ..."
  write_volume orthanc /var/lib/orthanc/db "$BACKUP/orthanc.tar.gz"
fi
if [ -f "$BACKUP/segmentations.tar.gz" ]; then
  echo "Segmentations ..."
  write_volume backend /data/segmentations "$BACKUP/segmentations.tar.gz"
fi

echo "Starting ..."
# Also brings the schema of an older backup up to date ("migrate"). Without the
# seeder, which would add demo studies.
docker compose up -d --scale orthanc-seeder=0

sql << 'SQL'
\c :db
SELECT (SELECT count(*) FROM reports) || ' reports, '
    || (SELECT count(*) FROM audit_events) || ' audit events';
SQL
echo "Done. Log in, open a study, and check the audit log with GET /api/v1/audit-log/verify."
