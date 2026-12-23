# Security-Hardening

Erforderliche Schritte zur Absicherung einer Radiolyze-Installation für den Produktionsbetrieb.
`docker-compose.yml` allein ist ein Entwicklungs-Setup und **nicht sicher** für klinische
Umgebungen; Ausgangspunkt ist [`prod.yml`](deployment.md#produktion).

---

## Bedrohungsmodell

| Bedrohung | Auswirkung |
|---|---|
| Geteilte oder vergessene Konten | Berichte werden unter fremdem Namen gelesen oder freigegeben |
| Werte aus `env.dev` in Verwendung | Triviale Übernahme von Orthanc, Datenbank und Konten |
| Unverschlüsselter HTTP-Verkehr | Patientendaten und Zugangsdaten im Klartext übertragen |
| PHI in Logs | Datenschutzverletzung, Compliance-Verstoß |
| Uneingeschränkter Netzwerkzugriff | Laterale Bewegung im Krankenhausnetz |

---

## Schritt 1: Alle Zugangsdaten setzen

Es gibt keine Standard-Zugangsdaten mehr zu ändern: `docker-compose.yml`
deklariert `ORTHANC_PASSWORD`, `POSTGRES_PASSWORD`, `SEGMENTER_API_KEY`,
`JWT_SECRET_KEY` und `ADMIN_PASSWORD` als Pflichtvariablen — der Stack startet nicht, solange einer
dieser Werte in `.env` fehlt. (`env.dev` dient ausschließlich lokalen Sandboxes;
seine Werte sind in diesem Repository öffentlich und dürfen nie in eine
Installation gelangen.)

### Orthanc

`.env` bearbeiten:

```bash
ORTHANC_USERNAME=radiologie_benutzer
ORTHANC_PASSWORD=<generieren: openssl rand -hex 24>
ORTHANC_CORS_ORIGIN=https://ihr-frontend-host
```

Nur Buchstaben und Ziffern verwenden, denn das Passwort steht auch in URLs.

`/etc/orthanc/orthanc.json` wird beim Container-Start aus `orthanc/orthanc.json.template`
generiert (siehe `orthanc/entrypoint.sh`) — diese drei Variablen genügen, `RegisteredUsers`
und der CORS-Origin werden automatisch befüllt und bleiben mit `.env` synchron. Keine
statische `orthanc.json` über den Container mounten; sie wird bei jedem Start neu erzeugt,
ein eingebundenes File an dieser Stelle würde entweder überschrieben (falls beschreibbar)
oder den Containerstart verhindern (falls read-only). Für Anpassungen über diese drei
Variablen hinaus stattdessen eine eigene `orthanc.json.template` einbinden.

Hinweis: `RegisteredUsers` erwartet bei Orthanc das Passwort im Klartext (kein
bcrypt-Hashing) — deshalb muss das Passwort aus `.env` kommen und darf nicht ins
Repository committet werden.

### PostgreSQL

Starkes Datenbank-Passwort in `.env` setzen; `docker-compose.yml` baut daraus
die `DATABASE_URL` für Backend, Worker und Migrationen:

```bash
POSTGRES_PASSWORD=<generieren: openssl rand -hex 32>
```

Es zählt nur beim Anlegen der Datenbank. Für eine bestehende siehe
[Secret-Rotationsplan](#schritt-7-secret-rotationsplan).

### JWT-Signing-Secret

```bash
JWT_SECRET_KEY=<generieren: openssl rand -hex 32>
ENVIRONMENT=production
```

Mit `ENVIRONMENT=production` weist das Backend ein zu kurzes oder das
Default-`JWT_SECRET_KEY` beim Start zurück, statt nur zu warnen (siehe
`backend/app/auth.py`).

### Erster Admin

```bash
ADMIN_PASSWORD=<mindestens 12 Zeichen>
```

Damit entsteht das erste Konto. Danach jeder Person ein eigenes geben, siehe
[Benutzerkonten verwalten](deployment.md#benutzerkonten-verwalten).

### Segmenter

Gemeinsames Secret zwischen Backend/Worker und Segmenter-Service; ohne es sind
alle Segmenter-Routen außer `/health` unauthentifiziert:

```bash
SEGMENTER_API_KEY=<generieren: openssl rand -hex 32>
```

---

## Schritt 2: TLS aktivieren

Alle Verbindungen zur Radiolyze-UI und -API müssen in Produktion verschlüsselt sein.
Das erledigt `prod.yml`, sobald ein Zertifikat in `certs/` liegt, samt HSTS und Umleitung
von HTTP. Siehe [Deployment-Leitfaden — Produktion](deployment.md#produktion).

---

## Schritt 3: Netzwerk-Isolierung

Interne Dienste (PostgreSQL, Redis, Orthanc) dürfen nicht von außerhalb des Servers erreichbar sein.

Alle Ports in `docker-compose.yml` sind an `127.0.0.1` gebunden, solange sie nicht
über `FRONTEND_BIND`, `ORTHANC_HTTP_BIND` oder `ORTHANC_DICOM_BIND` freigegeben
werden. Besser die Adresse des passenden Netzes angeben als `0.0.0.0`. Mit `prod.yml`
haben Backend, Datenbank und Redis gar keinen Port auf dem Host. Was offen ist, zeigt
`docker compose ps`.

!!! warning "ufw filtert veröffentlichte Docker-Ports nicht"
    Dockers eigene iptables-Regeln greifen vor denen von ufw. Ein auf `0.0.0.0`
    freigegebener Port ist von überall erreichbar, egal was die folgenden Regeln
    sagen. Einschränken über die Bind-Adresse, die Chain `DOCKER-USER` oder eine
    vorgelagerte Firewall.

Firewall-Regeln (UFW-Beispiel):

```bash
sudo ufw default deny incoming
sudo ufw allow from <client_subnetz> to any port 443 proto tcp
sudo ufw allow from <modalitaeten_subnetz> to any port 4242 proto tcp
sudo ufw allow from <admin_ips> to any port 22 proto tcp
sudo ufw enable
```

---

## Schritt 4: PHI in Logs deaktivieren

Namen und Berichtstexte gehören nicht in Logs, und nginx aus `prod.yml` lässt Query-Strings
weg, in denen Patienten-IDs stehen. Ein eigener Proxy braucht dafür ebenfalls ein passendes
Log-Format. Pfade werden protokolliert, und einer enthält die Patienten-ID
(`/api/v1/reports/by-patient/…`); die Logs von `frontend` und `backend` sind daher
vertraulich. Auf Weiteres prüfen:

```bash
# Backend-Logs auf Patientendaten prüfen:
docker compose logs backend | grep -i "patient\|name\|geburt" | head -20
```

---

## Schritt 5: Rate-Limiting

Eingebaut, gezählt pro Benutzer oder ohne Anmeldung pro Adresse:

| Was | Pro Minute |
|---|---|
| Login-Versuche für ein Konto von einer Adresse | 5 |
| Login-Versuche von einer Adresse | 30 |
| KI-Jobs starten | 10 |
| Segmentierungen starten | 5 |
| Diktate | 20 |
| Jeder andere Pfad | 100 (`RATE_LIMIT_DEFAULT`) |

Ohne `prod.yml` sehen hinter einem Proxy alle Clients wie einer aus. Dann
`RATE_LIMIT_TRUST_PROXY_HEADERS=true` setzen, aber nur, wenn dieser Proxy
`X-Forwarded-For` überschreibt und niemand das Backend an ihm vorbei erreicht.

---

## Schritt 6: Upload-Größenlimits

Der Webserver nimmt Anfragen bis 30 MB an, genug für Diktate (25 MB, `ASR_MAX_FILE_SIZE`).
DICOM-Uploads laufen nicht über ihn, sondern direkt an Orthanc. Das Archiv wächst, bis die
Platte voll ist, also überwachen. `MaximumStorageSize` in einem eigenen Template setzt eine
Grenze, aber Orthanc löscht dann die ältesten Patienten, um Platz zu schaffen, außer
`MaximumStorageMode` ist `Reject`.

---

## Schritt 7: Secret-Rotationsplan

| Secret | Rotationsintervall |
|---|---|
| JWT-Signing-Key | 90 Tage oder bei Personalwechsel |
| Orthanc-Passwort | 90 Tage oder bei Personalwechsel |
| PostgreSQL-Passwort | 180 Tage |
| Backup-Verschlüsselungsschlüssel | 180 Tage |

So geht es:

- **JWT-Key, Orthanc, Segmenter:** `.env` ändern, dann `docker compose up -d`. Ein neuer JWT-Key beendet alle Sitzungen; alle müssen sich neu anmelden.
- **PostgreSQL:** Ein neuer Wert in `.env` ändert das Passwort einer bestehenden Datenbank nicht. Beides ändern, dann neu starten:

```bash
docker compose exec db psql -U app app -c "ALTER USER app PASSWORD '<neu>'"
# POSTGRES_PASSWORD=<neu> in .env setzen
docker compose up -d
```

---

## Schritt 8: Audit-Log-Zugriff beschränken

Radiologen sehen Events zu Berichten und Studien; Logins, Konten und Exporte sehen nur Admins. Ein [eigener Proxy](deployment.md#hinter-einem-eigenen-proxy) kann das Lesen zusätzlich auf bestimmte IP-Adressen beschränken. Verlaufsseite und Benachrichtigungen bleiben dann überall sonst leer:

```nginx
location /api/v1/audit-log {
    # Arbeitsplätze müssen weiterhin melden, dass ein Bericht geöffnet wurde.
    limit_except POST {
        allow <compliance_office_ip>;
        deny all;
    }
    proxy_pass http://127.0.0.1:8080;
    # dazu die proxy_set_header-Zeilen aus "location /"
}
```

---

## Schritt 9: Dependency- und Image-Scanning

Die CI dieses Repositories prüft bei jeder Änderung die Python- und Node.js-Abhängigkeiten
(`pip-audit`, `npm audit`), den Code (CodeQL) und die Images (Trivy). Die Images auf dem
eigenen Server sind so alt wie der letzte Build, daher selbst scannen, zum Beispiel mit Trivy:

```bash
trivy image radiolyze-backend
trivy image radiolyze-frontend
trivy image radiolyze-segmenter

pip install pip-audit && pip-audit -r backend/requirements.txt
npm audit
```

`docker compose images` zeigt die Namen der Images.

---

## Produktions-Security-Checkliste

- [ ] Überall eigene Secrets, nichts aus `env.dev`
- [ ] Ein Konto pro Person, unbenutzte deaktiviert
- [ ] `prod.yml` im Einsatz, HTTPS mit gültigem Zertifikat
- [ ] Nur die nötigen Ports für andere Rechner offen
- [ ] Firewall-Regeln angewendet und getestet
- [ ] PHI erscheint nicht in Anwendungs-Logs
- [ ] Speicherplatz des DICOM-Archivs überwacht
- [ ] Secret-Rotationsplan dokumentiert
- [ ] Audit-Log-Endpoint-Zugriff beschränkt
- [ ] Image- und Dependency-Scans eingeplant
- [ ] Penetrationstest abgeschlossen (vor Go-Live)
- [ ] Backup-Verschlüsselung aktiviert
