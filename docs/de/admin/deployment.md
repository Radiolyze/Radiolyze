# Deployment-Leitfaden

Vollständige Radiolyze-Installation — von der Servervorbereitung bis zum laufenden, verifizierten System.
Lesen Sie zuerst [Systemanforderungen](index.md#systemanforderungen).

---

## Voraussetzungen

### Software

| Komponente | Mindestversion | Installation |
|---|---|---|
| Docker Engine | 24.x | [docs.docker.com/engine/install](https://docs.docker.com/engine/install/) |
| Docker Compose Plugin | v2.x | Bei Docker Desktop inklusive; Linux: `sudo apt install docker-compose-plugin` |
| Git | Aktuell | `sudo apt install git` |

Prüfen:

```bash
docker --version
docker compose version
git --version
```

### Ports

| Port | Dienst | Offen für | Freigabe über |
|---|---|---|---|
| 80, 443 | Webserver ([Produktion](#produktion)) | Client-Workstations | offen; `HTTP_BIND` schränkt ein |
| 5173 | Entwicklungsserver | — | `FRONTEND_BIND` |
| 8000 | Backend API | Nur intern (Frontend) | — |
| 8042 | Orthanc DICOMweb / UI | Modalitäten, Admin-Workstations | `ORTHANC_HTTP_BIND` |
| 4242 | DICOM C-STORE (Orthanc) | Modalitäten | `ORTHANC_DICOM_BIND` |
| 5433 | PostgreSQL | Nur intern | — (`POSTGRES_HOST_PORT` ändert den Port) |
| 6379 | Redis | Nur intern | — |
| 16686, 4318 | Jaeger (Traces) | Nur intern | — |

Ohne weitere Einstellung lauschen alle Ports nur auf `127.0.0.1`, der Stack ist
also von anderen Rechnern aus nicht erreichbar. Benötigte Ports in `.env`
freigeben, z. B. `ORTHANC_DICOM_BIND=0.0.0.0` für die Modalitäten.

---

## Schritt 1: Repository klonen

```bash
git clone https://github.com/radiolyze/radiolyze.git
cd radiolyze
```

---

## Schritt 2: Umgebung konfigurieren

```bash
cp env.example .env
```

`.env` mit Ihren Einstellungen bearbeiten. Die folgenden fünf Secrets sind
**Pflicht** — `docker-compose.yml` kennt dafür keine Standardwerte und startet
nicht (mit Nennung der fehlenden Variable), statt den Stack mit Zugangsdaten
hochzufahren, die in diesem Repository öffentlich sind:

```bash
# Pflicht-Secrets — echte Werte erzeugen, z. B. `openssl rand -hex 32`
POSTGRES_PASSWORD=...
ORTHANC_PASSWORD=...          # zugleich die DICOMweb-Zugangsdaten für Backend/Worker/Segmenter
SEGMENTER_API_KEY=...         # gemeinsames Secret zwischen Backend/Worker und Segmenter
JWT_SECRET_KEY=...            # >= 32 Zeichen; signiert das Auth-Cookie
ADMIN_PASSWORD=...            # >= 12 Zeichen; erster Login (ADMIN_USERNAME, Standard `admin`)

# Produktions-Härtung
ENVIRONMENT=production        # das Backend weist beim Start ein schwaches JWT_SECRET_KEY zurück
CORS_ORIGINS=https://radiolyze.example.com
ORTHANC_CORS_ORIGIN=https://radiolyze.example.com

# Für MedGemma erforderlich (auf huggingface.co beziehen)
HUGGINGFACE_HUB_TOKEN=hf_xxxxxxxxxxxxxxxx
```

DICOMweb-Zugangsdaten gelangen nie in den Browser: Das Frontend erreicht
Orthanc über den nginx-Proxy `/dicom-web/`, der Basic Auth serverseitig aus
`DICOM_WEB_PROXY_USERNAME` / `DICOM_WEB_PROXY_PASSWORD` injiziert.
Der Proxy leitet nur Lesezugriffe weiter (`GET`/`HEAD` auf Studien, Serien und
Instanzen) und nur für angemeldete Benutzer. Er fragt dazu bei jeder Anfrage das
Backend (`GET /api/v1/auth/session`) und lehnt ab, solange es nicht erreichbar ist.

---

## Schritt 3: Deployment-Modus wählen

=== "Nur CPU (Evaluation)"
    ```bash
    docker compose up --build -d
    ```

=== "NVIDIA GPU"
    ```bash
    sudo ./scripts/setup-nvidia-docker.sh

    docker compose \
      -f docker-compose.yml \
      -f docker/compose/gpu.yml \
      --profile gpu \
      up --build -d
    ```

=== "AMD ROCm"
    ```bash
    DOCKER_BUILDKIT=1 docker build -f docker/Dockerfile.rocm -t vllm-rocm .

    docker compose \
      -f docker-compose.yml \
      -f docker/compose/gpu.yml \
      -f docker/compose/rocm.yml \
      --profile rocm \
      up --build -d
    ```

=== "Mit Whisper ASR"
    ```bash
    docker compose \
      -f docker-compose.yml \
      -f docker/compose/whisper.yml \
      up --build -d
    ```

---

## Schritt 4: Dienste verifizieren

60–120 Sekunden warten, dann prüfen:

```bash
docker compose ps

curl http://localhost:8000/api/v1/health
curl -u "orthanc:$ORTHANC_PASSWORD" http://localhost:8042/system
```

---

## Schritt 5: DICOM-Daten prüfen

Beim ersten Start werden Beispielstudien geladen, mit [`prod.yml`](#produktion) nicht.
`ORTHANC_SEED_ENABLED=false` in `.env` schaltet das ab, `ORTHANC_SEED_MODE` wählt sie aus
(`minimal`, `mri`, `ct`, `multiframe`, `us`, `rg`, `compression`, `color`, `full`).

```bash
curl -s -u "orthanc:$ORTHANC_PASSWORD" http://localhost:8042/studies \
  | python3 -c "import sys,json; print(len(json.load(sys.stdin)), 'Studien')"
```

---

## Schritt 6: Anwendung öffnen

`http://localhost:5173` im Browser öffnen. Das ist der Entwicklungsserver. Für den
Zugriff von anderen Rechnern [Produktion](#produktion) einrichten.

---

## Produktions-Checkliste

- [ ] **Produktions-Setup mit HTTPS** — siehe [Produktion](#produktion)
- [ ] **Eigene Secrets in `.env`** — nichts aus `env.dev` übernommen
- [ ] **Konten angelegt** — eines pro Person, siehe [Benutzerkonten verwalten](#benutzerkonten-verwalten)
- [ ] **Firewall-Regeln angewendet** — nur 80/443 für Clients; der Rest ist mit `prod.yml` geschlossen
- [ ] **Backup konfiguriert** — siehe [Backup und Recovery](backup-recovery.md)
- [ ] **Monitoring eingerichtet** — siehe [Observability-Leitfaden](../operations/observability.md)
- [ ] **Security-Hardening abgeschlossen** — siehe [Security-Hardening](security-hardening.md)

---

## Produktion

`docker/compose/prod.yml` macht daraus eine Installation für Kliniknetze: die
fertig gebaute Web-App hinter nginx mit HTTPS statt des Entwicklungsservers,
Dienste, die nach einem Absturz oder Neustart von selbst wieder starten, keine
Demo-Studien, und nur der Webserver ist für andere Rechner offen.

**1. Zertifikat.** Als `fullchain.pem` und `privkey.pem` in `certs/` ablegen, als
Dateien, nicht als Links. Es kommt aus der PKI der eigenen Institution oder, bei
einem aus dem Internet erreichbaren Server, von Let's Encrypt.

**2. Einstellungen** in `.env`, zusätzlich zu den Secrets aus Schritt 2:

```bash
COMPOSE_FILE=docker-compose.yml:docker/compose/prod.yml
# Mit GPU:
# COMPOSE_FILE=docker-compose.yml:docker/compose/gpu.yml:docker/compose/prod.yml
# COMPOSE_PROFILES=gpu

ORTHANC_DICOM_BIND=10.1.2.3   # Adresse dieses Servers im Netz der Modalitäten
```

**3. Starten und prüfen:**

```bash
docker compose up --build -d
curl https://radiolyze.ihrkrankenhaus.de/api/v1/health   # {"status":"ok"}
```

Das Backend startet nicht mit einem schwachen `JWT_SECRET_KEY` und auch nicht,
solange ein Admin noch das Passwort `admin` hat. Es lauscht nicht mehr auf
`localhost:8000`; stattdessen die öffentliche Adresse verwenden.

### Zertifikat erneuern

Die Dateien in `certs/` ersetzen, dann:

```bash
docker compose exec frontend nginx -s reload
```

Mit Certbot funktioniert
`certbot certonly --webroot -w /opt/radiolyze/certs/acme -d <Name>` im laufenden
Betrieb. Das Kopieren der Dateien und das Neuladen gehören in einen
`--deploy-hook`. Für das allererste Zertifikat `--standalone` vor dem ersten
Start verwenden.

### Hinter einem eigenen Proxy

Terminiert bereits ein anderer Proxy TLS, das Zertifikat weglassen und nginx
mitteilen, wem es die Adresse des Clients glauben darf:

```bash
TLS_CERT_PATH=
HTTP_BIND=127.0.0.1
HTTP_PORT=8080
HTTPS_PORT=8443               # unbenutzt
TRUSTED_PROXIES=172.16.0.0/12 # ein Proxy auf demselben Host kommt aus Dockers Netz
```

```nginx
location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    client_max_body_size 30m;
    proxy_read_timeout 300s;
}
```

Zugegriffen werden muss trotzdem über HTTPS, denn nur dort wird das
Sitzungs-Cookie gesendet.

### Eine bestehende Installation umstellen

Die Daten bleiben erhalten, denn die Volumes sind dieselben.

1. [Sichern](backup-recovery.md).
2. Das Admin-Passwort ändern, falls es noch `admin` ist, siehe
   [Benutzerkonten verwalten](#benutzerkonten-verwalten).
3. `COMPOSE_FILE` wie oben setzen. `NGINX_SERVER_NAME` und `ENABLE_HSTS`
   entfernen; HSTS sendet nginx selbst. `docker/compose/tls.yml` gibt es nicht mehr.
4. `docker compose up --build -d --remove-orphans`
5. Die Demo-Studien in Orthancs eigener Oberfläche löschen, falls sie geladen wurden.

---

## Benutzerkonten verwalten

Der erste Start legt einen Admin aus `ADMIN_USERNAME` / `ADMIN_PASSWORD` an. Spätere
Änderungen dieser Werte in `.env` bewirken nichts. Eine Oberfläche für Konten gibt es noch
nicht, daher über die API. Die Rollen sind `radiologist` (Befundung) und `admin` (zusätzlich
Konten, QA-Regeln, Prompts, Leitlinien, Trainings-Export und das ganze Audit-Log):

```bash
API=http://localhost:8000/api/v1/auth
curl -c cookies.txt -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"<aktuell>"}' $API/login

# Eigenes Passwort ändern (mindestens 12 Zeichen)
curl -b cookies.txt -c cookies.txt -H 'Content-Type: application/json' \
  -d '{"current_password":"<aktuell>","new_password":"<neu>"}' $API/me/password

# Konto anlegen
curl -b cookies.txt -H 'Content-Type: application/json' \
  -d '{"username":"<name>","password":"<initial>","role":"radiologist"}' $API/users

# Id eines Benutzers suchen, dann das Konto deaktivieren oder das Passwort zurücksetzen
curl -b cookies.txt $API/users
curl -b cookies.txt -X PATCH -H 'Content-Type: application/json' \
  -d '{"is_active":false}' $API/users/<id>
curl -b cookies.txt -X PATCH -H 'Content-Type: application/json' \
  -d '{"password":"<neu>"}' $API/users/<id>

rm cookies.txt
```

Mit `ENVIRONMENT=production` wird das Cookie nur über HTTPS gesendet; dort die
öffentliche `https://`-Adresse statt `localhost:8000` verwenden. Deaktivieren und
Passwortwechsel wirken sofort, auch für bereits offene Sitzungen.

---

## Aktualisieren

```bash
git pull origin main
docker compose up --build -d
docker compose ps
curl http://localhost:8000/api/v1/health
```

Vorher ein [Backup](backup-recovery.md) machen. Dieselben Overlay-Dateien wie bei der
Installation verwenden; mit `COMPOSE_FILE` in `.env` geschieht das von selbst. Mit
`prod.yml` für den Health-Check die öffentliche Adresse verwenden.

Datenbank-Migrationen laufen automatisch: Der Dienst `migrate` wendet sie an, bevor
Backend und Worker starten (`docker compose logs migrate`).

**Upgrade auf Ports nur an Loopback und Pflichtvariable `ADMIN_PASSWORD`:** Compose
startet erst, wenn `ADMIN_PASSWORD` in `.env` steht (vorhandene Konten bleiben, wie sie
sind). Alle Ports sind für andere Rechner geschlossen, bis sie über die `*_BIND`-Variablen
freigegeben werden, und alle müssen sich einmal neu anmelden.

**Upgrade auf die eigene Segmentierungs-Queue:** `docker compose up -d` startet
den neuen Dienst `worker-segmentation`. Mit eigener Compose-Datei einen zweiten
Worker mit `python -m app.worker segmentation` starten oder den vorhandenen ohne
Argumente; er bearbeitet dann beide Queues. Laufende Segmentierungen vor dem
Upgrade abschließen lassen.

**Update von einem Deployment vor der Container-Härtung:** Die Backend-,
Worker- und Segmenter-Images laufen jetzt als Non-Root-Benutzer `appuser`
(UID 1000) statt als root. Wurden die Named Volumes `seg-data` (und bei
GPU-Segmenter-Deployments `totalseg-models`) mit einer älteren Version
dieser Images angelegt, gehören sie noch root — nach dem Pull der neuen
Images einmalig die Berechtigungen korrigieren, bevor die Container
gestartet werden:

```bash
docker compose run --rm --user root backend chown -R 1000:1000 /data/segmentations
# nur bei GPU-Segmenter:
docker compose -f docker-compose.yml -f docker/compose/gpu.yml run --rm --user root segmenter chown -R 1000:1000 /models
```

Frisch angelegte Volumes bei einer Neuinstallation benötigen diesen Schritt
nicht — sie werden automatisch mit den richtigen Berechtigungen angelegt.

---

## Fehlerbehebung Erstinstallation

```bash
# Logs eines Dienstes anzeigen
docker compose logs --tail=50 backend

# Port-Konflikte prüfen
sudo lsof -i :5173

# Keine Studien in der Arbeitsliste
docker compose logs orthanc-seeder
docker compose up orthanc-seeder   # erneut laden

# GPU nicht erkannt
```
Siehe [GPU-Setup](gpu-setup.md#fehlerbehebung).
