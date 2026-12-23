#!/bin/sh
# Renders the nginx configuration at startup. The official nginx image runs
# every script in /docker-entrypoint.d/ before it starts nginx.
#
#   DICOM_WEB_PROXY_USERNAME/PASSWORD  Orthanc's credentials, added to /dicom-web
#   TLS_CERT_PATH/TLS_KEY_PATH         serve HTTPS on 8443, redirect 8080 to it
#   TRUSTED_PROXIES                    addresses of a proxy in front of this one,
#                                      whose X-Forwarded-For is believed
#
# envsubst only gets the variables named here, so that nginx's own $host, $uri
# and so on stay as they are.
set -eu

fail() {
  echo "FATAL: $1 - refusing to start nginx." >&2
  exit 1
}

# No default: a fallback would silently use the well-known orthanc/orthanc.
[ -n "${DICOM_WEB_PROXY_PASSWORD:-}" ] || fail "DICOM_WEB_PROXY_PASSWORD is not set"
DICOM_WEB_PROXY_AUTH_B64=$(printf '%s:%s' "${DICOM_WEB_PROXY_USERNAME:-orthanc}" "$DICOM_WEB_PROXY_PASSWORD" | base64 | tr -d '\n')

# The container's own DNS server, in Docker 127.0.0.11.
NGINX_RESOLVER=$(awk '$1 == "nameserver" { print ($2 ~ /:/) ? "[" $2 "]" : $2; exit }' /etc/resolv.conf)

REAL_IP_CONFIG=""
for proxy in ${TRUSTED_PROXIES:-}; do
  REAL_IP_CONFIG="${REAL_IP_CONFIG}set_real_ip_from $proxy; "
done
if [ -n "$REAL_IP_CONFIG" ]; then
  REAL_IP_CONFIG="${REAL_IP_CONFIG}real_ip_header X-Forwarded-For; real_ip_recursive on;"
fi

export DICOM_WEB_PROXY_AUTH_B64 NGINX_RESOLVER REAL_IP_CONFIG

cd /etc/nginx
# shellcheck disable=SC2016
envsubst '${DICOM_WEB_PROXY_AUTH_B64}' < templates.d/app.conf.template > app.conf
# shellcheck disable=SC2016
envsubst '${NGINX_RESOLVER} ${REAL_IP_CONFIG}' < templates.d/default.conf.template > conf.d/default.conf

if [ -n "${TLS_CERT_PATH:-}" ]; then
  for file in "$TLS_CERT_PATH" "$TLS_KEY_PATH"; do
    [ -r "$file" ] || fail "The certificate file $file is missing or not readable"
  done
  # shellcheck disable=SC2016
  envsubst '${TLS_CERT_PATH} ${TLS_KEY_PATH}' < templates.d/listen-https.conf.template > listen.conf
else
  cp templates.d/listen-http.conf listen.conf
fi
