#!/usr/bin/env bash
# Log in, create a report, check it and queue an AI job, against a running
# backend. Leaves one report behind, so not for a system with real patients.
#
#   ADMIN_PASSWORD=... ./scripts/smoke-backend.sh
set -euo pipefail

API="${API_BASE_URL:-http://localhost:8000}/api/v1"
: "${ADMIN_PASSWORD:?set ADMIN_PASSWORD, as in .env}"

COOKIES="$(mktemp)"
trap 'rm -f "$COOKIES"' EXIT
post() { # <path> <json>
  curl -sS --fail-with-body -b "$COOKIES" -c "$COOKIES" "$API$1" \
    -H "Content-Type: application/json" -d "$2"
}
field() { python3 -c "import json, sys; print(json.load(sys.stdin)['$1'])"; }

echo "Checking API health..."
curl -sSf "$API/health" > /dev/null

echo "Logging in..."
post /auth/login "$(ADMIN_USERNAME="${ADMIN_USERNAME:-admin}" ADMIN_PASSWORD="$ADMIN_PASSWORD" python3 -c \
  'import json, os; print(json.dumps({"username": os.environ["ADMIN_USERNAME"], "password": os.environ["ADMIN_PASSWORD"]}))')" > /dev/null

echo "Creating a report..."
report_id="$(post /reports/create \
  '{"study_id":"SMOKE-STUDY-1","patient_id":"SMOKE-PATIENT-1","findings_text":"Smoke test."}' | field id)"

echo "Running the QA checks..."
post /reports/qa-check "{\"report_id\":\"$report_id\",\"findings_text\":\"Smoke test.\"}" | field checks > /dev/null

echo "Queueing an AI job..."
job_id="$(post /inference/queue "{\"report_id\":\"$report_id\",\"findings_text\":\"Smoke test.\"}" | field job_id)"
curl -sSf -b "$COOKIES" "$API/inference/status/$job_id" > /dev/null

echo "Smoke check OK."
