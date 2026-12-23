# Security Hardening

This guide describes the steps required to harden a Radiolyze installation for production use.
The default Docker Compose setup is **not secure** for clinical environments.

---

## Threat Model

Radiolyze processes protected health information (PHI). The primary threats are:

| Threat | Impact |
|---|---|
| Unauthenticated access to the UI | Any user can read and approve reports |
| Default credentials in use | Trivial takeover of Orthanc, database |
| Unencrypted HTTP traffic | Patient data and credentials transmitted in cleartext |
| PHI in logs | Privacy breach, compliance violation |
| Unrestricted network access | Lateral movement within hospital network |

---

## Step 1: Set All Credentials

There are no default credentials to change: `docker-compose.yml` declares
`ORTHANC_PASSWORD`, `POSTGRES_PASSWORD`, `SEGMENTER_API_KEY`,
`JWT_SECRET_KEY` and `ADMIN_PASSWORD` as required variables, so the stack refuses to start until
each one has a value in `.env`. (`env.dev` exists only for local sandboxes —
its values are public in this repository and must never reach a deployment.)

### Orthanc

Edit `.env`:

```bash
ORTHANC_USERNAME=radiology_user
ORTHANC_PASSWORD=<generate-with: openssl rand -base64 24>
ORTHANC_CORS_ORIGIN=https://your-frontend-host
```

`orthanc/orthanc.json` is rendered from `orthanc/orthanc.json.template` at container
startup (see `orthanc/entrypoint.sh`), so these three variables are all that's needed —
`RegisteredUsers` and the CORS origin are filled in automatically and stay in sync with
`.env`. Do not mount a static `orthanc.json` over the container; it is regenerated on
every start and any bind-mounted file at that path would either be overwritten (if
writable) or make the container fail to start (if read-only). To change anything beyond
these three variables, mount your own `orthanc.json.template` instead.

Note: Orthanc's `RegisteredUsers` takes the plaintext password shown above directly
(there is no bcrypt hashing step) — that's why the password must come from `.env`,
not be committed to the repository.

### PostgreSQL

Set a strong database password in `.env`; `docker-compose.yml` builds
`DATABASE_URL` for backend, worker and migrations from it:

```bash
POSTGRES_PASSWORD=<generate-with: openssl rand -base64 32>
```

### JWT Signing Secret

```bash
JWT_SECRET_KEY=<generate-with: openssl rand -hex 32>
ENVIRONMENT=production
```

`ENVIRONMENT=production` makes the backend reject a short or default
`JWT_SECRET_KEY` at startup instead of only warning (see
`backend/app/auth.py`).

### Segmenter

Shared secret between backend/worker and the segmenter service; without it
every segmenter route but `/health` is unauthenticated:

```bash
SEGMENTER_API_KEY=<generate-with: openssl rand -hex 32>
```

---

## Step 2: Enable TLS (HTTPS)

All traffic to the Radiolyze UI and API must be encrypted in production. See [Deployment Guide — Adding HTTPS](deployment.md#adding-https-nginx-reverse-proxy).

After enabling TLS:

- Enable HSTS header (included in the sample NGINX config).
- Redirect all HTTP traffic to HTTPS.
- Verify with: `curl -v https://radiolyze.yourhospital.example/api/v1/health`

---

## Step 3: Network Isolation

Internal services (PostgreSQL, Redis, Orthanc) must not be accessible from outside the Docker network or the server.

In `docker-compose.yml`, verify that these services do **not** have `ports:` entries exposing them to the host:

```yaml
# WRONG — exposes Postgres to all interfaces:
postgres:
  ports:
    - "5432:5432"

# CORRECT — internal only (no ports: entry):
postgres:
  expose:
    - "5432"
```

Every port in `docker-compose.yml` is bound to `127.0.0.1` unless you open it
with `FRONTEND_BIND`, `ORTHANC_HTTP_BIND` or `ORTHANC_DICOM_BIND`. Prefer the
address of the network that needs it over `0.0.0.0`.

!!! warning "ufw does not filter published Docker ports"
    Docker's own iptables rules are evaluated before ufw's. A port opened on
    `0.0.0.0` is reachable from everywhere, whatever the ufw rules below say.
    Restrict it by bind address, in the `DOCKER-USER` chain, or on a firewall
    in front of the host.

Firewall rules on the host should only allow:

| Port | Protocol | From |
|---|---|---|
| 80 | TCP | Client workstations |
| 443 | TCP | Client workstations |
| 4242 | TCP | DICOM modalities only |
| 22 | TCP | Admin IP ranges only |
| All others | — | Deny |

Apply with UFW (example):

```bash
sudo ufw default deny incoming
sudo ufw allow from <client_subnet> to any port 443 proto tcp
sudo ufw allow from <modality_subnet> to any port 4242 proto tcp
sudo ufw allow from <admin_ips> to any port 22 proto tcp
sudo ufw enable
```

---

## Step 4: Disable PHI in Logs

The application is configured to avoid logging PHI, but verify your Docker and NGINX log settings:

```bash
# Check backend logs for any patient names or IDs:
docker compose logs backend | grep -i "patient\|name\|dob\|birth" | head -20
```

For NGINX, use a log format that excludes query parameters containing IDs:

```nginx
log_format privacy_safe '$remote_addr - $remote_user [$time_local] '
                        '"$request_method $uri $server_protocol" $status';
access_log /var/log/nginx/access.log privacy_safe;
```

---

## Step 5: Rate Limiting

Built in, counted per user, or per address without a login:

| What | Per minute |
|---|---|
| Login attempts for one account from one address | 5 |
| Login attempts from one address | 30 |
| Starting AI jobs | 10 |
| Starting segmentations | 5 |
| Dictations | 20 |
| Any other path | 100 (`RATE_LIMIT_DEFAULT`) |

Without `prod.yml`, a proxy in front makes all clients look like one. Set
`RATE_LIMIT_TRUST_PROXY_HEADERS=true` then, but only if that proxy overwrites
`X-Forwarded-For` and nobody can reach the backend around it.

---

## Step 6: DICOM Upload Limits

Prevent oversized uploads from crashing the system:

```nginx
client_max_body_size 500M;   # Adjust to your largest expected study size
```

In Orthanc, set `MaximumStorageSize` to limit disk usage.

---

## Step 7: Secret Rotation Policy

Establish a rotation schedule:

| Secret | Rotation frequency |
|---|---|
| JWT signing key | 90 days or on staff change |
| Orthanc password | 90 days or on staff change |
| PostgreSQL password | 180 days |
| Backup encryption key | 180 days |

Document each rotation in a change log. After rotating the JWT key, all active sessions are invalidated (users must log in again).

---

## Step 8: Audit Log Access Control

The audit log endpoint (`GET /api/v1/audit-log`) exposes sensitive workflow data. Restrict it:

- Radiologists see the events of reports and studies; logins, accounts and exports are only shown to admins.
- Consider placing this endpoint behind an additional NGINX location with IP-based restrictions. The history page then stays empty elsewhere:

```nginx
location /api/v1/audit-log {
    # Workstations still have to report that a report was opened.
    limit_except POST {
        allow <compliance_office_ip>;
        deny all;
    }
    proxy_pass http://localhost:8000;
}
```

---

## Step 9: Dependency and Image Scanning

Run regular security scans:

```bash
# Scan Docker images
docker scout cves radiolyze-backend
docker scout cves radiolyze-frontend

# Scan Python dependencies (from repo root)
pip install safety
safety check -r backend/requirements.txt

# Scan Node.js dependencies
npm audit
```

Integrate into CI/CD for automatic scanning on each build.

---

## Production Security Checklist

Copy and track completion:

- [ ] All default credentials changed (Orthanc, PostgreSQL, JWT)
- [ ] TLS enabled with valid certificate
- [ ] HSTS header active
- [ ] HTTP → HTTPS redirect active
- [ ] Internal services not exposed on host ports
- [ ] Firewall rules applied and tested
- [ ] PHI not appearing in application logs
- [ ] Rate limiting configured in NGINX
- [ ] Upload size limits set
- [ ] Secret rotation schedule documented
- [ ] Audit log endpoint access restricted
- [ ] Dependency scan integrated in CI
- [ ] Penetration test completed (before go-live)
- [ ] Backup encryption enabled (see [Backup and Recovery](backup-recovery.md))

---

## Further Reading

- [Security Architecture](../operations/security.md) — design decisions and RBAC baseline
- [EU AI Act Compliance](../compliance/checklist.md) — regulatory requirements
- [Internet Usage Policy](../operations/internet-usage.md) — egress control
