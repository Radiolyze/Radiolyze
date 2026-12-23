# Security

## Goals

- Protection of PHI and clinical workflows
- Traceability (Audit Logs)
- Minimized attack surface (on-prem, no egress)

## Transport

- HTTPS with HSTS from `docker/compose/prod.yml`, see the [Deployment Guide](../admin/deployment.md#production)
- Between the containers traffic is not encrypted; it stays in the Docker network of one host
- Do not expose internal traffic (DB/Redis/Orthanc) publicly

## AuthN/AuthZ

- Login with name and password. The session token (JWT, 8 hours, `JWT_EXPIRE_MINUTES`) is an HttpOnly cookie with `SameSite=Strict`. There is no connection to a directory (OIDC, LDAP) and no second factor
- Changing a password or disabling an account ends the open sessions
- Backend and workers talk to the segmenter with `SEGMENTER_API_KEY`; Redis and vLLM have no login of their own and are only protected by the network
- Orthanc uses Basic Auth. Browsers never see it: the `/dicom-web` proxy adds it for logged-in users and only forwards reads

### Roles

| Role | Studies, reports, sign-off | Accounts, QA rules, prompts, guidelines, training export, whole audit log |
| --- | --- | --- |
| `radiologist` | Yes | No |
| `admin` | Yes | Yes |

There is no restriction to certain patients or studies, and no read-only role.

## Secrets & Keys

- Secrets must not be stored in the repo; use ENV/.env only (deployment)
- Rotate JWT secrets, DB passwords, Orthanc credentials
- Store backups encrypted (document key rotation)

## Data Handling

- No PHI in client-side logs
- Anonymize DICOM where possible
- The audit log contains hashes of the input, but also the beginning of AI texts (240 characters) and the comment of a peer review. Treat it as patient data
- Radiologists read the audit events of reports and studies, admins everything

## Rate Limiting

- Built in, per user, or per address without a login; see [Security Hardening](../admin/security-hardening.md#step-5-rate-limiting)
- The web server accepts requests of up to 30 MB

## Network & Isolation

- Redis, Postgres, and Orthanc in internal network only
- No open ports for workers/queues
- Firewall allowlist for UI/API

## Backups & Recovery

- Regular DB backups (test restores)
- Document retention periods (compliance)

## Security Testing

- Dependency, code and image scans run in the CI of this repository
- Pen test/threat model before production rollout

## Internet Usage

See [Internet Usage Strategy](internet-usage.md) for
egress policy, model updates, and audit.
