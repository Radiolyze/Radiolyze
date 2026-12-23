#!/usr/bin/env bash
# Start the production setup with a certificate of its own, and use it: from the
# command line and with a browser. Removes everything afterwards.
#
#   ./scripts/tests/production.sh
#
# Needs `npm ci` and a Chromium for Playwright.
set -euo pipefail
cd "$(dirname "$0")/../.."

export COMPOSE_PROJECT_NAME=radiolyze-production-test
export COMPOSE_FILE=docker-compose.yml:docker/compose/prod.yml:scripts/tests/compose.prod-test.yml
export COMPOSE_PROFILES=""
export HTTP_BIND=127.0.0.1 HTTP_PORT=18080 HTTPS_PORT=18443
export POSTGRES_PASSWORD=pw ORTHANC_USERNAME=pacs ORTHANC_PASSWORD=pacs-pw SEGMENTER_API_KEY=key
export ADMIN_USERNAME=chief ADMIN_PASSWORD=a-long-password
JWT_SECRET_KEY="$(openssl rand -hex 32)"
export JWT_SECRET_KEY

WORK="$(mktemp -d)"
export TLS_CERTS_DIR="$WORK/certs"
trap 'docker compose down --volumes --timeout 1 > /dev/null 2>&1; rm -rf "$WORK"' EXIT

SITE=https://localhost:18443
web() { curl -sS --noproxy '*' --cacert "$TLS_CERTS_DIR/fullchain.pem" "$@"; }
status() { web -o /dev/null -w '%{http_code}' "$@"; }
expect() { # <what> <expected> <actual>
  if [ "$2" != "$3" ]; then
    echo "FAIL: $1: expected '$2', got '$3'" >&2
    docker compose logs --tail 20 frontend backend >&2
    exit 1
  fi
  echo "ok: $1"
}
wait_for() { # <what> <command...>
  for _ in $(seq 90); do
    if "${@:2}" > /dev/null 2>&1; then return; fi
    sleep 1
  done
  expect "$1" yes no
}
is_up() { [ "$(status "$SITE/api/v1/health")" = 200 ]; }
login() { # <user> <password> [<curl option>...]
  status "$SITE/api/v1/auth/login" -H 'Content-Type: application/json' \
    -d "{\"username\":\"$1\",\"password\":\"$2\"}" "${@:3}"
}

mkdir "$TLS_CERTS_DIR"
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=localhost \
  -addext "subjectAltName=DNS:localhost" \
  -keyout "$TLS_CERTS_DIR/privkey.pem" -out "$TLS_CERTS_DIR/fullchain.pem" 2> /dev/null
chmod 600 "$TLS_CERTS_DIR/privkey.pem"

docker compose up -d
wait_for "the application starts" is_up

# --- The web server ---------------------------------------------------------
expect "HTTP is redirected" "301 https://localhost/x?y=1" \
  "$(curl -s --noproxy '*' -o /dev/null -w '%{http_code} %{redirect_url}' 'http://127.0.0.1:18080/x?y=1' -H 'Host: localhost')"
page="$(web -D - "$SITE/some/route")"
expect "the built app is served, not the development server" 1 "$(grep -c 'src="/assets/' <<< "$page")"
expect "HSTS" 1 "$(grep -ci '^strict-transport-security' <<< "$page")"
asset="$(grep -o '/assets/[^"]*\.js' <<< "$page" | head -1)"
headers="$(web -D - -o /dev/null "$SITE$asset")"
expect "assets keep the headers that web workers need" 1 "$(grep -ci '^cross-origin-embedder-policy: require-corp' <<< "$headers")"
expect "assets are cached" 1 "$(grep -ci '^cache-control: .*immutable' <<< "$headers")"

# --- Login and images -------------------------------------------------------
python3 - > "$WORK/study.json" << 'PY'
import base64, json, struct, zlib
size = 64
rows = b"".join(b"\0" + bytes(100 + x for x in range(size)) for _ in range(size))
chunk = lambda kind, data: struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 0, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b"")
tags = {"PatientID": "P-4711", "PatientName": "Production^Test", "StudyDate": "20260101",
        "StudyDescription": "Thorax", "SeriesDescription": "PA", "Modality": "CR"}
print(json.dumps({"Tags": tags, "Content": "data:image/png;base64," + base64.b64encode(png).decode()}))
PY
pacs() { curl -sSf --noproxy '*' -u pacs:pacs-pw "http://127.0.0.1:18042$1" "${@:2}"; }
wait_for "Orthanc starts" pacs /system
pacs /tools/create-dicom -X POST -d "@$WORK/study.json" > /dev/null

expect "images need a login" 401 "$(status "$SITE/dicom-web/studies")"
expect "login" 200 "$(login chief a-long-password -c "$WORK/cookies")"
expect "the session cookie is only sent over HTTPS" 1 \
  "$(awk '/radiolyze_token/ && $4 == "TRUE"' "$WORK/cookies" | wc -l | tr -d ' ')"
studies="$(web -b "$WORK/cookies" "$SITE/dicom-web/studies?PatientID=P-4711")"
expect "images after the login, and no demo studies" 1 "$(grep -o '"0020000D"' <<< "$studies" | wc -l | tr -d ' ')"
expect "Orthanc's own API stays closed" "403 403" \
  "$(status -b "$WORK/cookies" "$SITE/dicom-web/patients") $(status -b "$WORK/cookies" -X DELETE "$SITE/dicom-web/studies/1")"
expect "climbing out of the path ends in the app" 1 \
  "$(web -b "$WORK/cookies" --path-as-is "$SITE/dicom-web/studies/%2e%2e/%2e%2e/patients" | grep -c 'src="/assets/')"
expect "no patient ids in the web server's log" 0 "$(docker compose logs frontend | grep -c P-4711 || true)"

# --- Limits -----------------------------------------------------------------
for attempt in 1 2 3 4 5; do
  expect "wrong password, attempt $attempt" 401 "$(login doctor wrong -H "X-Forwarded-For: 10.0.0.$attempt")"
done
expect "guessing is slowed down, whatever address the client claims" 429 \
  "$(login doctor wrong -H 'X-Forwarded-For: 10.0.0.9')"
expect "others can still log in" 200 "$(login chief a-long-password)"

# --- In a browser -----------------------------------------------------------
E2E_PRODUCTION=1 E2E_BASE_URL="$SITE" npx playwright test e2e/production.spec.ts --reporter=line --trace off

# --- A report in the PACS ----------------------------------------------------
study="$(grep -A1 '"0020000D"' <<< "$studies" | grep -o '[0-9.]\{20,\}' | head -1)"
report() { # <path> [<curl option>...], for the report that the browser opened
  web -b "$WORK/cookies" -H 'Content-Type: application/json' "$SITE/api/v1/reports/report-$study$1" "${@:2}"
}
is_archived() { report "/export-sr?format=dicom" -o /dev/null -D - | tr -d '\r' | sed -n 's/^x-archived: //ip'; }
text='{"findings_text":"Herz normal gross, Lunge frei belueftet, kein Erguss, keine Stauung.","impression_text":"Unauffaellig."}'
version="$(report "" -X PATCH -d "$text" | sed 's/.*"version":"\([^"]*\)".*/\1/')"
expect "a draft stays out of the PACS" false "$(is_archived)"
report /views -o /dev/null -d "{\"version\":\"$version\"}"
expect "signing" 200 "$(report /finalize -o /dev/null -w '%{http_code}' -d '{}')"
expect "a signed report is stored, exported once or twice" "true true" "$(is_archived) $(is_archived)"
count() { pacs /tools/find -d "{\"Level\":\"Instance\",\"Query\":{\"Modality\":\"$1\"}}" | grep -c -- '-' || true; }
expect "as one object of the same study" "1 image, 1 report, 1 study" \
  "$(count CR) image, $(count SR) report, $(pacs /studies | grep -c -- '-') study"

CURL_CA_BUNDLE="$TLS_CERTS_DIR/fullchain.pem" NO_PROXY=localhost API_BASE_URL="$SITE" \
  ./scripts/smoke-backend.sh > /dev/null
echo "ok: the smoke test"

# --- Operation --------------------------------------------------------------
without_restart=""
for id in $(docker compose ps -q); do
  if [ "$(docker inspect -f '{{.HostConfig.RestartPolicy.Name}}' "$id")" != unless-stopped ]; then
    without_restart="$without_restart $(docker inspect -f '{{.Name}}' "$id")"
  fi
done
expect "everything starts again by itself" "" "$without_restart"
# shellcheck disable=SC2016
expect "only the web server and Orthanc are published" "8042 8080 8443" \
  "$(docker compose ps -q | xargs docker inspect -f '{{range $p, $b := .NetworkSettings.Ports}}{{if $b}}{{$p}}{{"\n"}}{{end}}{{end}}' | grep -o '^[0-9]*' | sort -n | xargs)"

docker compose exec -T backend python -c 'import os; os.kill(1, 15)'
sleep 2
wait_for "the application comes back after a crash" is_up
echo "ok: the application comes back after a crash"

# Another container takes the address of the backend, as after an update.
docker compose rm -sf backend > /dev/null 2>&1
docker run -d --rm --name "$COMPOSE_PROJECT_NAME-other" --network "${COMPOSE_PROJECT_NAME}_default" \
  postgres:16 sleep 300 > /dev/null
docker compose up -d backend > /dev/null 2>&1
wait_for "nginx finds the backend at a new address" is_up
docker rm -f "$COMPOSE_PROJECT_NAME-other" > /dev/null
echo "ok: nginx finds the backend at a new address"

# Restored from a backup.
./scripts/backup.sh "$WORK/backups" > /dev/null 2>&1
wait_for "Orthanc starts again after the backup" pacs /system
pacs "/studies/$(pacs /studies | tr -d '[]" \n')" -X DELETE > /dev/null
./scripts/restore.sh --yes "$WORK"/backups/radiolyze-* > "$WORK/restore.log" 2>&1 || cat "$WORK/restore.log"
wait_for "the application runs after a restore" is_up
expect "login after a restore" 200 "$(login chief a-long-password -c "$WORK/cookies")"
wait_for "Orthanc starts again" pacs /system
studies="$(web -b "$WORK/cookies" "$SITE/dicom-web/studies")"
expect "the study is back" 1 "$(grep -o '"0020000D"' <<< "$studies" | wc -l | tr -d ' ')"
echo "All good."
