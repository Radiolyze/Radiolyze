# Contributing-Leitfaden

Entwicklungsumgebung einrichten, Code nach Radiolyze-Standards schreiben und Änderungen mergen lassen.

---

## Vor dem Start

1. [Entwicklungssetup](setup.md) lesen — vollständigen Stack lokal zum Laufen bringen
2. [Styleguide](styleguide.md) lesen — UI-, Code- und Sprachkonventionen
3. Offene Issues prüfen bevor ein Duplikat erstellt wird
4. Für größere Änderungen (neue Features, Architekturänderungen): zuerst ein Issue öffnen

---

## Entwicklungsumgebung

```bash
# Vollständiger Stack (CPU-Modus); vorher einmalig: cp env.dev .env
docker compose up --build

# Nur Frontend
npm install && npm run dev   # → http://localhost:5173

# Nur Backend
cd backend && pip install -r requirements.txt -r requirements-dev.txt && uvicorn app.main:app --reload

# Alle Prüfungen vor dem Commit
npm run typecheck && npm run lint && npm run format:check && npm run test
cd backend && ruff check . && ruff format --check . && mypy app && python -m pytest tests/ -v
```

---

## Branch-Strategie

| Branch-Typ | Benennung | Merged in |
|---|---|---|
| Feature | `feat/kurze-beschreibung` | `main` |
| Bugfix | `fix/kurze-beschreibung` | `main` |
| Dokumentation | `docs/kurze-beschreibung` | `main` |
| Hotfix | `hotfix/kurze-beschreibung` | `main` + Tag |

- Ein Branch pro Arbeitspaket
- Branches kurz halten (Merge innerhalb von Tagen)
- Vor PR auf `main` rebasen

---

## Commit-Messages

[Conventional Commits](https://www.conventionalcommits.org/) verwenden:

```
<typ>(<scope>): <kurze Beschreibung>
```

Typen: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `style`, `perf`

Beispiele:

```
feat(qa): regex_match-Regeltyp hinzufügen
fix(asr): leere Whisper-Antwort abfangen
docs(compliance): FMEA-Tabelle zu risk-management.md hinzufügen
```

---

## Code-Standards

### TypeScript / Frontend

- **Striktes TypeScript** — `strict: true`; kein `any` ohne Begründung
- **Keine neuen Abhängigkeiten** ohne Team-Review. Für das *Upgrade* einer bestehenden Abhängigkeit siehe [Dependency-Policy](dependencies.md)
- **Dark-Mode-kompatibel** — alle UI-Änderungen in hellem und dunklem Modus testen
- **Barrierefreiheit** — Tastaturfokus muss sichtbar sein; interaktive Elemente müssen zugängliche Labels haben
- **Kein PHI in Console-Logs** — `console.log(patientName)` ist niemals akzeptabel

### Python / Backend

- **Typannotationen auf allen öffentlichen Funktionen**
- **Kein nacktes `except:`** — immer spezifische Ausnahmen abfangen
- **Kein PHI in Log-Statements** — IDs und Hashes loggen, keine Namen oder Textinhalte
- **DB-Operationen** — SQLAlchemy-Session aus `deps.py` verwenden
- **Datenbankschema** — nach Änderungen an `backend/app/models.py`: `alembic revision --autogenerate -m "..."` in `backend/`, und die Migration committen

---

## Pre-Commit-Checkliste

- [ ] `npm run typecheck`, `npm run lint`, `npm run format:check` und `npm run test` ohne Fehler
- [ ] In `backend/`: `ruff check .`, `ruff format --check .`, `mypy app` und die Tests ohne Fehler
- [ ] Kein PHI in Log-Statements
- [ ] Tastaturkürzel funktionieren korrekt
- [ ] Dark Mode korrekt
- [ ] Audit-Events für neue signifikante Aktionen vorhanden
- [ ] Neue Umgebungsvariablen in `env.example` dokumentiert und in `docker-compose.yml` weitergereicht (`backend/tests/test_compose_env.py` prüft das)
- [ ] Sichtbare Änderung: Eintrag in `CHANGELOG.md` unter „Unreleased“
- [ ] API-Änderungen in `docs/en/api/` dokumentiert

---

## Pull-Request-Prozess

1. PR gegen `main` öffnen mit klarem Titel (Conventional-Commits-Format)
2. PR-Beschreibung muss enthalten:
   - Welches Problem gelöst wird
   - Wie manuell zu testen ist
   - Screenshots bei UI-Änderungen
3. Mindestens einen Reviewer zuweisen
4. Alle CI-Checks müssen vor dem Merge bestehen

---

## Test-Anforderungen

- **Neue Backend-Logik**: Unit-Test in `backend/tests/`
- **Neue API-Endpunkte**: pytest-Test. `tests/test_authz_endpoints.py` schlägt von selbst fehl, wenn eine Route ohne Anmeldung antwortet
- **Neue Frontend-Komponenten und Hooks**: Vitest-Test; die CI schlägt fehl, wenn die Abdeckung unter die Schwellen in `vitest.config.ts` fällt
- **Sicherheitsrelevante Änderungen**: Peer-Review durch zweite Person

Siehe [Testing-Leitfaden](testing.md) für Test-Runner-Befehle.

---

## Sicherheitssensible Bereiche

| Bereich | Risiko | Was prüfen |
|---|---|---|
| `backend/app/auth.py` | Authentifizierungs-Bypass | JWT-Validierung, Token-Ablauf, Rollenprüfungen |
| `backend/app/asr_providers.py` | Audio-Datenhandling | Kein Audio auf Disk; kein PHI in Logs |
| `backend/app/audit.py` | Audit-Log-Integrität | Events bei allen erforderlichen Aktionen |
| `backend/app/qa_engine.py`, `services/qa_service.py` | QA-Bypass | Eigene Regeln machen die eingebauten Prüfungen nur strenger; Änderungen an Regeln stehen im Audit-Log |
| `backend/app/services/report_service.py` | Falscher Text unterschrieben | Zeilensperre, Versionsprüfung und Audit-Event bei jedem Schreiben, siehe [Freigegebene Reports](../architecture/backend.md#freigegebene-reports) |
| `server/dicomWebGuard.ts`, `docker/nginx/app.conf.template` | Zugriff auf Orthanc | Beide Proxys brauchen dieselben Regeln |
| Jedes Log-Statement | PHI-Leakage | Kein Name, Geburtsdatum, Patienten-ID, roher Befundtext |

---

## Dokumentation

- **Alle nutzerseitigen Änderungen** → relevante `docs/en/`-Seiten aktualisieren
- **DE-Übersetzungen** → passende `docs/de/`-Seiten aktualisieren
- **Neue Seiten** → zu `mkdocs.yml`-Nav + DE `nav_translations` hinzufügen
- **Docs lokal bauen** um tote Links zu finden:

```bash
pip install -r docs/requirements.txt
python3 -m mkdocs build --strict
```

---

## Verwandte Seiten

- [Entwicklungssetup](setup.md)
- [Styleguide](styleguide.md)
- [Dependency-Policy](dependencies.md)
- [Testing-Leitfaden](testing.md)
- [ASR-Provider-Leitfaden](asr-providers.md)
- [QA-Regeln-Leitfaden](qa-rules.md)
