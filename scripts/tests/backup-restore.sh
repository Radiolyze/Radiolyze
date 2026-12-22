#!/usr/bin/env bash
# Back up a small installation, damage it, restore it, and compare. Runs in a
# compose project of its own, which it removes afterwards.
#
#   ./scripts/tests/backup-restore.sh
set -euo pipefail
cd "$(dirname "$0")/../.."

export COMPOSE_PROJECT_NAME=radiolyze-backup-test
export COMPOSE_FILE=docker-compose.yml:scripts/tests/compose.stub.yml
export COMPOSE_PROFILES=""
# Not the defaults, so that a name written into the scripts would fail.
export POSTGRES_USER=clinic POSTGRES_DB=clinic-reports POSTGRES_PASSWORD=pw
export ORTHANC_USERNAME=pacs ORTHANC_PASSWORD=pacs-pw
export ADMIN_PASSWORD=unused JWT_SECRET_KEY=unused SEGMENTER_API_KEY=unused

WORK="$(mktemp -d)"
trap 'docker compose down --volumes --timeout 1 > /dev/null 2>&1; rm -rf "$WORK"' EXIT

query() { docker compose exec -T db psql -qAt -U clinic "${2:-clinic-reports}" -c "$1"; }
pacs() {
  # While Orthanc starts, Docker already accepts the connection and drops it.
  for _ in $(seq 60); do
    curl -sf -o /dev/null -u pacs:pacs-pw http://127.0.0.1:18042/system && break
    sleep 1
  done
  curl -sSf -u pacs:pacs-pw "http://127.0.0.1:18042$1" "${@:2}"
}
seg() { docker compose exec -T backend sh -c "$1"; }
expect() { # <what> <expected> <actual>
  if [ "$2" != "$3" ]; then
    echo "FAIL: $1: expected '$2', got '$3'" >&2
    exit 1
  fi
  echo "ok: $1"
}

docker compose up -d --wait db
docker compose up -d
query "CREATE TABLE reports (id text PRIMARY KEY, findings_text text);
       CREATE TABLE audit_events (seq int);
       INSERT INTO reports VALUES ('r-1', 'Größe <5 mm'); INSERT INTO audit_events VALUES (1), (2);"
study='{"Tags":{"PatientID":"P1","PatientName":"Test"}}'
pacs /tools/create-dicom -X POST -d "$study" > /dev/null
seg 'mkdir -p /data/segmentations/job-1 && echo mesh > /data/segmentations/job-1/1.glb && chown -R 1000:1000 /data/segmentations'

./scripts/backup.sh "$WORK/backups"
BACKUP="$(echo "$WORK"/backups/radiolyze-*)"
expect "nothing unfinished is left" "" "$(find "$WORK/backups" -name '*.partial')"
expect "only the owner can read it" 700 "$(stat -c %a "$BACKUP")"
expect "Orthanc runs again" 1 "$(pacs /studies | grep -c '"')"

query "UPDATE reports SET findings_text = 'changed'; DELETE FROM audit_events;"
pacs "/studies/$(pacs /studies | tr -d '[]" \n')" -X DELETE > /dev/null
seg 'rm -r /data/segmentations/job-1; echo new > /data/segmentations/later'

cp -R "$BACKUP" "$WORK/damaged"
echo x >> "$WORK/damaged/database.dump"
if ./scripts/restore.sh --yes "$WORK/damaged" > /dev/null 2>&1; then
  expect "a damaged backup is refused" refused restored
fi
if echo no | ./scripts/restore.sh "$BACKUP" > /dev/null 2>&1; then
  expect "a restore has to be confirmed" refused restored
fi
expect "refusing changes nothing" changed "$(query 'SELECT findings_text FROM reports')"

./scripts/restore.sh --yes "$BACKUP"
expect "the report is back" "Größe <5 mm" "$(query 'SELECT findings_text FROM reports')"
expect "the audit log is back" 2 "$(query 'SELECT count(*) FROM audit_events')"
expect "the previous database was kept" 1 \
  "$(query "SELECT count(*) FROM pg_database WHERE datname LIKE 'clinic-reports_before_%'" postgres)"
expect "the study is back" 1 "$(pacs /studies | grep -c '"')"
expect "the segmentation is back" mesh "$(seg 'cat /data/segmentations/job-1/1.glb')"
expect "later files are gone" "" "$(seg 'ls /data/segmentations | grep later || true')"
expect "the owner is kept" 1000 "$(seg 'stat -c %u /data/segmentations/job-1/1.glb')"

./scripts/backup.sh --db-only "$WORK/db-only"
expect "--db-only saves the database" "SHA256SUMS commit database.dump" \
  "$(find "$WORK/db-only" -type f -printf '%f\n' | sort | paste -sd ' ')"
docker compose stop db > /dev/null 2>&1
if ./scripts/backup.sh "$WORK/failing" > /dev/null 2>&1; then
  expect "a failed dump is an error" error success
fi
expect "a failed backup never looks complete" "" "$(find "$WORK/failing" -maxdepth 1 -name '*Z')"
echo "All good."
