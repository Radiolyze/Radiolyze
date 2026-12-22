# Backup und Recovery

Dieser Leitfaden beschreibt, wie eine Radiolyze-Installation gesichert und wiederhergestellt wird und wie sich beides prüfen lässt.

---

## Was gesichert werden muss

| Komponente | Was gespeichert wird | Wo |
|---|---|---|
| **PostgreSQL** | Berichte, Audit-Events, Konten, Modell-Metriken | Volume `postgres-data` (Dienst `db`) |
| **Orthanc** | DICOM-Studien (Pixeldaten und Metadaten) | Volume `orthanc-data` (Dienst `orthanc`) |
| **Segmentierungen** | Masken und 3D-Modelle; die Datenbank verweist darauf | Volume `seg-data` (Dienst `backend`) |
| **Konfiguration** | Zugangsdaten und Einstellungen | `.env` |

!!! danger "Alles sichern"
    Der Verlust einer Komponente macht das System nicht wiederherstellbar oder nicht konform. EU AI Act Art. 12 verlangt die Aufbewahrung der Audit-Logs; sie liegen in PostgreSQL.

---

## Sichern

```bash
./scripts/backup.sh /backup
```

Das schreibt `/backup/radiolyze-<UTC-Zeit>/` mit dem Datenbank-Dump, beiden Archiven, der `.env`, dem Commit des Codes und Prüfsummen. Diesen Namen bekommt das Verzeichnis erst, wenn alles vollständig ist und wieder gelesen werden konnte. Bei einem Fehler endet das Skript mit einem Exit-Code ungleich 0 und hinterlässt ein `.partial`-Verzeichnis.

- **Orthanc ist gestoppt, während seine Dateien kopiert werden.** In dieser Zeit lassen sich keine Bilder öffnen oder empfangen. Der Rest läuft weiter.
- `./scripts/backup.sh --db-only /backup` sichert nur die Datenbank, ohne Unterbrechung, zum Beispiel stündlich.
- Das Backup enthält Patientendaten und Zugangsdaten. Nur wer es angelegt hat, kann es lesen. **Es ist nicht verschlüsselt**, siehe Empfehlungen unten.
- Änderungen an Dateien im Repository, etwa Compose-Overlays oder ein Reverse Proxy, sind nicht enthalten.

### Jede Nacht (Cron)

```bash
# crontab von root (crontab -e)
0 2 * * * /opt/radiolyze/scripts/backup.sh /backup >> /var/log/radiolyze-backup.log 2>&1 || echo "Radiolyze-Backup fehlgeschlagen" | mail -s "Backup fehlgeschlagen" admin@example.org
```

Den `mail`-Befehl durch die eigene Alarmierung ersetzen. Das Skript löscht nie alte Backups. Sobald die Aufbewahrungsfrist feststeht, zum Beispiel 90 Tage:

```bash
0 5 * * * find /backup -maxdepth 1 -name 'radiolyze-*Z' -mtime +90 -exec rm -r {} +
```

### Mit Compose-Overlays

Die Skripte verwenden dasselbe Projekt wie ein einfaches `docker compose` im Repository. Wer mit `-f` oder `--profile` startet, trägt das in die `.env` ein:

```bash
COMPOSE_FILE=docker-compose.yml:docker/compose/gpu.yml
COMPOSE_PROFILES=gpu
```

---

## Empfehlungen

| Anforderung | Empfehlung |
|---|---|
| Externer Standort | Backups auf einen separaten Server oder verschlüsselten Cloud-Storage kopieren |
| Verschlüsselung | At-rest verschlüsseln: `tar cz radiolyze-<Zeit> \| gpg --symmetric > radiolyze-<Zeit>.tar.gz.gpg` |
| Aufbewahrung | ≥90 Tage für Audit-Logs; ≥7 Jahre für klinische Berichte (lokale Vorschriften prüfen) |
| Zugriffskontrolle | Backup-Verzeichnis auf root oder ein Backup-Konto beschränken |
| Monitoring | Alarm, wenn der Exit-Code nicht 0 ist und wenn kein neues Backup entsteht |

---

## Wiederherstellen

```bash
./scripts/restore.sh /backup/radiolyze-20260428T020000Z
```

Das Skript prüft die Prüfsummen, fragt nach, stoppt alles, was schreibt, stellt wieder her, aktualisiert das Datenbankschema, falls das Backup älter als der Code ist, und startet das System.

- **Die aktuelle Datenbank bleibt erhalten** als `<Name>_before_<Zeit>`. Scheitert die Wiederherstellung, ist sie weiter in Verwendung. Nach der Prüfung kann sie gelöscht werden; `docker compose exec db psql -U app -l app` listet sie auf.
- **DICOM-Archiv und Segmentierungen werden ersetzt.** Von den aktuellen gibt es keine zweite Kopie. Werden sie noch gebraucht, vorher sichern.

### Auf einer neuen Maschine

```bash
git clone https://github.com/Radiolyze/Radiolyze.git /opt/radiolyze && cd /opt/radiolyze
git checkout "$(cat /backup/radiolyze-20260428T020000Z/commit)"
cp /backup/radiolyze-20260428T020000Z/env .env
./scripts/restore.sh /backup/radiolyze-20260428T020000Z
```

### Ergebnis prüfen

1. Anmelden und einen Bericht mit Bildern öffnen.
2. Als Admin `GET /api/v1/audit-log/verify` aufrufen. Die Antwort muss `"valid": true` enthalten.

---

## Backups testen

Ein ungetestetes Backup ist kein Backup. `./scripts/tests/backup-restore.sh` beweist bei jeder Änderung am Code, dass die Skripte funktionieren, mit einer kleinen Datenbank und einem kleinen Archiv in einem eigenen Compose-Projekt. Über die **eigenen** Backups sagt das nichts.

| Test | Häufigkeit | Verfahren |
|---|---|---|
| Wiederherstellung | Monatlich | Auf einer Testmaschine; Anzahl der Berichte und Studien vergleichen, eine Studie öffnen, Audit-Log verifizieren |
| Vollständige DR-Übung | Jährlich | Alles auf frischer Hardware, nur aus dem Backup |

Jeden Test mit Datum, Ergebnis und verantwortlicher Person dokumentieren.

---

## Audit-Log-Aufbewahrung

Audit-Logs liegen in der PostgreSQL-Tabelle `audit_events`.

- **EU AI Act Art. 12** verlangt die Aufbewahrung für die Lebensdauer des KI-Systems plus eine vom Mitgliedstaat festgelegte Frist.
- **DSGVO** verlangt, dass personenbezogene Daten nicht länger als nötig aufbewahrt werden.
- Die Frist vor jeder Löschung mit der oder dem Datenschutzbeauftragten abstimmen. Gelöschte Events unterbrechen die Hash-Kette, `verify` meldet das.

Vor einer Löschung exportieren:

```bash
docker compose exec -T db psql -U app app \
  -c "\copy (SELECT * FROM audit_events ORDER BY seq) TO STDOUT WITH CSV HEADER" \
  > /archiv/audit_export_$(date +%Y%m%d).csv
```

`app` ist der Standardwert von `POSTGRES_USER` und `POSTGRES_DB`. Den Export so ablegen, dass nur Compliance- und Admin-Rollen ihn lesen können.
