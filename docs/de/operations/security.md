# Security

## Ziele

- Schutz von PHI und klinischen Workflows
- Nachvollziehbarkeit (Audit Logs)
- Minimierte Angriffsoberflaeche (On-Prem, kein Egress)

## Transport

- HTTPS mit HSTS ueber `docker/compose/prod.yml`, siehe [Deployment-Leitfaden](../admin/deployment.md#produktion)
- Zwischen den Containern ist der Verkehr nicht verschluesselt; er bleibt im Docker-Netzwerk eines Hosts
- Interner Traffic (DB/Redis/Orthanc) nicht oeffentlich exponieren

## AuthN/AuthZ

- Anmeldung mit Name und Passwort. Das Session-Token (JWT, 8 Stunden, `JWT_EXPIRE_MINUTES`) ist ein HttpOnly-Cookie mit `SameSite=Strict`. Es gibt keine Anbindung an ein Verzeichnis (OIDC, LDAP) und keinen zweiten Faktor
- Ein Passwortwechsel oder das Deaktivieren eines Kontos beendet die offenen Sitzungen
- Backend und Worker sprechen mit dem Segmenter ueber `SEGMENTER_API_KEY`; Redis und vLLM haben keinen eigenen Login und sind nur durch das Netzwerk geschuetzt
- Orthanc nutzt Basic Auth. Browser sehen sie nie: Der `/dicom-web`-Proxy ergaenzt sie fuer angemeldete Benutzer und leitet nur Lesezugriffe weiter

### Rollen

| Rolle | Studien, Berichte, Freigabe | Konten, QA-Regeln, Prompts, Leitlinien, Trainings-Export, ganzes Audit-Log |
| --- | --- | --- |
| `radiologist` | Ja | Nein |
| `admin` | Ja | Ja |

Eine Beschraenkung auf bestimmte Patienten oder Studien gibt es nicht, ebenso keine Rolle nur zum Lesen.

## Secrets & Keys

- Secrets nicht im Repo, nur via ENV/.env (Deployment)
- Rotation fuer JWT Secrets, DB Passwoerter, Orthanc Credentials
- Backups verschluesselt speichern (Key Rotation dokumentieren)

## Data Handling

- Keine PHI in Client-Logs
- Anonymisierung von DICOM, wenn moeglich
- Das Audit-Log enthaelt Hashes der Eingaben, aber auch den Anfang von KI-Texten (240 Zeichen) und den Kommentar eines Peer Reviews. Wie Patientendaten behandeln
- Radiologen lesen die Audit-Events zu Berichten und Studien, Admins alles

## Rate Limiting

- Eingebaut, pro Benutzer oder ohne Anmeldung pro Adresse; siehe [Security-Hardening](../admin/security-hardening.md#schritt-5-rate-limiting)
- Der Webserver nimmt Anfragen bis 30 MB an

## Netzwerk & Isolation

- Redis, Postgres und Orthanc nur im internen Netzwerk
- Keine offenen Ports fuer Worker/Queues
- Firewall Allowlist fuer UI/API

## Backups & Recovery

- Regelmaessige DB Backups (Tests fuer Restore)
- Aufbewahrungsfristen dokumentieren (Compliance)

## Security Testing

- Dependency-, Code- und Image-Scans laufen in der CI dieses Repositories
- Pen-Test/Threat Model vor Prod Rollout

## Internetnutzung

Siehe [Internetnutzung Strategie](internet-usage.md) fuer
Egress-Policy, Modell-Updates und Audit.
