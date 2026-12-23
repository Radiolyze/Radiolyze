# Security Hardening

This guide describes the steps required to harden a Radiolyze installation for production use.
`docker-compose.yml` alone is a development setup and **not secure** for clinical environments;
start from [`prod.yml`](deployment.md#production).

---

## Threat Model

Radiolyze processes protected health information (PHI). The primary threats are:

| Threat | Impact |
|---|---|
| Shared or forgotten accounts | Reports are read or signed under someone else's name |
| Values from `env.dev` in use | Trivial takeover of Orthanc, database and accounts |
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
ORTHANC_PASSWORD=<generate-with: openssl rand -hex 24>
ORTHANC_CORS_ORIGIN=https://your-frontend-host
```

Use only letters and digits, because the password is also put into URLs.

`/etc/orthanc/orthanc.json` is rendered from `orthanc/orthanc.json.template` at container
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
POSTGRES_PASSWORD=<generate-with: openssl rand -hex 32>
```

It only counts when the database is created. For an existing one see
[Secret Rotation](#step-7-secret-rotation-policy).

### JWT Signing Secret

```bash
JWT_SECRET_KEY=<generate-with: openssl rand -hex 32>
ENVIRONMENT=production
```

`ENVIRONMENT=production` makes the backend reject a short or default
`JWT_SECRET_KEY` at startup instead of only warning (see
`backend/app/auth.py`).

### First Admin

```bash
ADMIN_PASSWORD=<at least 12 characters>
```

It creates the first account. Then give every person an account of their own, see
[Managing user accounts](deployment.md#managing-user-accounts).

### Segmenter

Shared secret between backend/worker and the segmenter service; without it
every segmenter route but `/health` is unauthenticated:

```bash
SEGMENTER_API_KEY=<generate-with: openssl rand -hex 32>
```

---

## Step 2: Enable TLS (HTTPS)

All traffic to the Radiolyze UI and API must be encrypted in production. `prod.yml` does that once a certificate is in `certs/`, HSTS and the redirect from HTTP included. See [Deployment Guide — Production](deployment.md#production).

Verify with: `curl -v https://radiolyze.yourhospital.example/api/v1/health`

---

## Step 3: Network Isolation

Internal services (PostgreSQL, Redis, Orthanc) must not be accessible from outside the server.

Every port in `docker-compose.yml` is bound to `127.0.0.1` unless you open it
with `FRONTEND_BIND`, `ORTHANC_HTTP_BIND` or `ORTHANC_DICOM_BIND`. Prefer the
address of the network that needs it over `0.0.0.0`. With `prod.yml`, backend,
database and Redis have no port on the host at all. Check what is open with
`docker compose ps`.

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

Names and report texts do not belong in the logs, and nginx from `prod.yml` leaves out query strings, which carry patient ids. Paths are logged, and one of them contains the patient id (`/api/v1/reports/by-patient/…`), so treat the logs of `frontend` and `backend` as confidential. Check for more:

```bash
# Check backend logs for any patient names or IDs:
docker compose logs backend | grep -i "patient\|name\|dob\|birth" | head -20
```

A proxy of your own needs a log format without query strings as well:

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

## Step 6: Upload Limits

The web server accepts requests of up to 30 MB, enough for dictations (25 MB, `ASR_MAX_FILE_SIZE`). DICOM uploads do not go through it, only directly to Orthanc. The archive grows until the disk is full, so monitor it. `MaximumStorageSize` in a template of your own sets a limit, but Orthanc then deletes the oldest patients to make room unless `MaximumStorageMode` is `Reject`.

---

## Step 7: Secret Rotation Policy

Establish a rotation schedule:

| Secret | Rotation frequency |
|---|---|
| JWT signing key | 90 days or on staff change |
| Orthanc password | 90 days or on staff change |
| PostgreSQL password | 180 days |
| Backup encryption key | 180 days |

Document each rotation in a change log. How to:

- **JWT key, Orthanc, segmenter:** change `.env`, then `docker compose up -d`. A new JWT key ends all sessions; users have to log in again.
- **PostgreSQL:** a new value in `.env` does not change the password of an existing database. Change both, then restart:

```bash
docker compose exec db psql -U app app -c "ALTER USER app PASSWORD '<new>'"
# set POSTGRES_PASSWORD=<new> in .env
docker compose up -d
```

---

## Step 8: Audit Log Access Control

The audit log endpoint (`GET /api/v1/audit-log`) exposes sensitive workflow data. Restrict it:

- Radiologists see the events of reports and studies; logins, accounts and exports are only shown to admins.
- A [proxy of your own](deployment.md#behind-a-proxy-of-your-own) can additionally restrict reading to certain addresses. The history page and the notifications then stay empty elsewhere:

```nginx
location /api/v1/audit-log {
    # Workstations still have to report that a report was opened.
    limit_except POST {
        allow <compliance_office_ip>;
        deny all;
    }
    proxy_pass http://127.0.0.1:8080;
    # plus the proxy_set_header lines of "location /"
}
```

---

## Step 9: Dependency and Image Scanning

The CI of this repository checks the Python and Node.js dependencies (`pip-audit`, `npm audit`), the code (CodeQL) and the images (Trivy) with every change. The images on your server are as old as your last build, so scan them yourself, for example with Trivy:

```bash
trivy image radiolyze-backend
trivy image radiolyze-frontend
trivy image radiolyze-segmenter

pip install pip-audit && pip-audit -r backend/requirements.txt
npm audit
```

`docker compose images` shows the names of the images.

---

## Production Security Checklist

Copy and track completion:

- [ ] Own secrets for everything, nothing from `env.dev`
- [ ] One account per person, unused ones disabled
- [ ] `prod.yml` in use, HTTPS with a valid certificate
- [ ] Only the necessary ports open to other machines
- [ ] Firewall rules applied and tested
- [ ] PHI not appearing in application logs
- [ ] Disk usage of the DICOM archive monitored
- [ ] Secret rotation schedule documented
- [ ] Audit log endpoint access restricted
- [ ] Image and dependency scans scheduled
- [ ] Penetration test completed (before go-live)
- [ ] Backup encryption enabled (see [Backup and Recovery](backup-recovery.md))

---

## Further Reading

- [Security Architecture](../operations/security.md) — design decisions and RBAC baseline
- [EU AI Act Compliance](../compliance/checklist.md) — regulatory requirements
- [Internet Usage Policy](../operations/internet-usage.md) — egress control
