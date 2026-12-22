#!/usr/bin/env bash
# Back up everything a Radiolyze installation cannot rebuild: the database, the
# DICOM archive, the segmentations and the configuration. Restore with
# scripts/restore.sh.
#
#   ./scripts/backup.sh [--db-only] <target directory>
#
# Writes <target directory>/radiolyze-<UTC time>/. The directory only gets this
# name once it is complete and has been read back; anything that fails before
# leaves a ".partial" directory and a non-zero exit code. Old backups are not
# deleted.
#
# Orthanc is stopped while its files are copied, because the index and the image
# files must match. --db-only leaves it running and saves the database alone.
#
# Uses the same project as a plain `docker compose` in this repository, so
# COMPOSE_FILE, COMPOSE_PROFILES and COMPOSE_PROJECT_NAME apply.
set -euo pipefail
umask 077 # contains patient data and credentials

DB_ONLY=false
if [ "${1:-}" = "--db-only" ]; then
  DB_ONLY=true
  shift
fi
if [ $# -ne 1 ]; then
  echo "Usage: $0 [--db-only] <target directory>" >&2
  exit 2
fi

mkdir -p "$1"
TARGET="$(cd "$1" && pwd)"
cd "$(dirname "$0")/.."

NAME="radiolyze-$(date -u +%Y%m%dT%H%M%SZ)"
PARTIAL="$TARGET/$NAME.partial"
mkdir "$PARTIAL"

# Reads a volume through the service that owns it, whatever the project is called.
# As root: the files belong to the user of the service.
read_volume() { # <service> <path>
  docker compose run --rm --no-deps -T --user 0 --entrypoint tar "$1" -czf - -C "$2" .
}

echo "Database ..."
# The credentials are the ones the container itself was started with.
# shellcheck disable=SC2016
docker compose exec -T db sh -c 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' \
  > "$PARTIAL/database.dump"
docker compose exec -T db pg_restore --list < "$PARTIAL/database.dump" > /dev/null

if [ "$DB_ONLY" = false ]; then
  if [ -n "$(docker compose ps -q --status running orthanc)" ]; then
    trap 'docker compose start orthanc' EXIT
    docker compose stop orthanc
  fi
  echo "DICOM archive ..."
  read_volume orthanc /var/lib/orthanc/db > "$PARTIAL/orthanc.tar.gz"
  if [ -n "$(trap -p EXIT)" ]; then
    trap - EXIT
    docker compose start orthanc
  fi

  echo "Segmentations ..."
  read_volume backend /data/segmentations > "$PARTIAL/segmentations.tar.gz"

  for archive in "$PARTIAL"/*.tar.gz; do
    tar -tzf "$archive" > /dev/null
  done

  if [ -f .env ]; then cp .env "$PARTIAL/env"; fi
fi

# The code this data belongs to.
git rev-parse HEAD > "$PARTIAL/commit" 2> /dev/null || echo unknown > "$PARTIAL/commit"

(cd "$PARTIAL" && sha256sum -- * > SHA256SUMS)
mv "$PARTIAL" "$TARGET/$NAME"
echo "Done: $TARGET/$NAME ($(du -sh "$TARGET/$NAME" | cut -f1))"
