# Contributing Guide

How to set up for development, write code that meets Radiolyze's standards, and get changes merged.

---

## Before You Start

1. Read the [Development Setup](setup.md) guide — get the full stack running locally
2. Read [Style Guide](styleguide.md) — UI, code, and language conventions
3. Check open issues for existing discussion before creating a duplicate
4. For large changes (new features, architectural changes), open an issue first to discuss approach

---

## Development Environment

See [Setup](setup.md) for the full quickstart. Key commands:

```bash
# Start full stack (CPU mode); once before: cp env.dev .env
docker compose up --build

# Frontend only (faster iteration)
npm install && npm run dev
# → http://localhost:5173

# Backend only
cd backend && pip install -r requirements.txt -r requirements-dev.txt && uvicorn app.main:app --reload
# → http://localhost:8000

# Run all checks before committing
npm run typecheck && npm run lint && npm run format:check && npm run test
cd backend && ruff check . && ruff format --check . && mypy app && python -m pytest tests/ -v
```

---

## Branch Strategy

| Branch type | Naming | Merges into |
|---|---|---|
| Feature | `feat/short-description` | `main` |
| Bug fix | `fix/short-description` | `main` |
| Documentation | `docs/short-description` | `main` |
| Hotfix | `hotfix/short-description` | `main` + tag |

- One branch per work package
- Keep branches short-lived (merge within days, not weeks)
- Rebase on `main` before opening a PR; never merge `main` into your branch

---

## Commit Messages

Follow [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <short description>

<optional body>
```

Types: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `style`, `perf`

Examples:

```
feat(qa): add regex_match rule type
fix(asr): handle empty response from Whisper endpoint
docs(compliance): add FMEA table to risk-management.md
test(backend): add unit tests for evaluate_rules()
```

Scope is optional but helpful: `viewer`, `reporting`, `qa`, `asr`, `inference`, `auth`, `admin`, `docs`.

---

## Code Standards

### TypeScript / Frontend

- **Strict TypeScript** — `strict: true` in `tsconfig.app.json`; no `any` without justification
- **No new dependencies without team review** — check bundle size impact; prefer built-in or already-used libraries. For *upgrading* an existing dependency, see the [Dependency Policy](dependencies.md)
- **Dark mode compatible** — test all UI changes in both light and dark mode
- **Accessibility** — keyboard focus must be visible; interactive elements must have accessible labels
- **No PHI in console logs** — `console.log(patientName)` is never acceptable

```bash
# Type check
npm run typecheck

# Lint
npm run lint
```

### Python / Backend

- **Type annotations on all public functions** — use `from __future__ import annotations`
- **No bare `except:`** — always catch specific exceptions
- **No PHI in log statements** — log IDs and hashes, not names or text content
- **Environment variable access** — a malformed or blank value must not take the service down; use helpers such as `_env_flag()` / `_env_int()` in `inference_utils.py`
- **DB operations** — use the SQLAlchemy session from `deps.py`; never raw SQL strings

- **Database schema** — after changing `backend/app/models.py`: `alembic revision --autogenerate -m "..."` in `backend/`, and commit the migration

```bash
cd backend
ruff check . && ruff format --check .
mypy app
python -m pytest tests/ -v
```

---

## Pre-Commit Checklist

Before opening a PR, verify:

- [ ] `npm run typecheck`, `npm run lint`, `npm run format:check` and `npm run test` pass
- [ ] In `backend/`: `ruff check .`, `ruff format --check .`, `mypy app` and the tests pass
- [ ] No PHI (patient name, DOB, raw findings) in any log statement
- [ ] Keyboard shortcuts work correctly (test manually)
- [ ] Dark mode looks correct
- [ ] Accessibility focus is visible on new interactive elements
- [ ] Audit events are created for any new significant action (report state changes, AI calls, admin operations)
- [ ] If adding a new env var: documented in `env.example` and passed on in `docker-compose.yml` (`backend/tests/test_compose_env.py` checks it)
- [ ] User-visible change: entry in `CHANGELOG.md` under "Unreleased"
- [ ] If changing the API: `docs/en/api/endpoints.md` and `docs/en/api/schemas.md` updated

---

## Pull Request Process

1. Open a PR against `main` with a clear title (Conventional Commits format)
2. PR description must include:
   - What problem this solves
   - How to test it manually
   - Screenshots for any UI changes
3. Assign at least one reviewer
4. All CI checks must pass before merge

**PR title format:**

```
feat(qa): add min_length rule type with configurable target field
```

---

## Testing Requirements

- **New backend logic**: unit test in `backend/tests/` covering happy path + error case
- **New API endpoints**: a pytest test. `tests/test_authz_endpoints.py` fails on its own if a route answers without a login
- **New frontend components and hooks**: a Vitest test; CI fails when the coverage drops below the thresholds in `vitest.config.ts`
- **Security-relevant changes** (auth, input validation, logging): peer review by a second person

See [Testing Guide](testing.md) for test runner commands and E2E setup.

---

## Security-Sensitive Areas

Extra care required when touching:

| Area | Risk | What to check |
|---|---|---|
| `backend/app/auth.py` | Authentication bypass | JWT validation, token expiry, role checks |
| `backend/app/asr_providers.py` | Audio data handling | No audio written to disk, no PHI in logs |
| `backend/app/audit.py` | Audit log integrity | Events fire on all required actions; no PHI in metadata |
| `backend/app/qa_engine.py`, `services/qa_service.py` | QA bypass | Own rules only make the built-in checks stricter; changes to rules are audited |
| `backend/app/services/report_service.py` | Wrong text signed | Row lock, version check and audit event on every write, see [Signed reports](../architecture/backend.md#signed-reports) |
| `server/dicomWebGuard.ts`, `docker/nginx/app.conf.template` | Access to Orthanc | Both proxies need the same rules |
| Any logging statement | PHI leakage | Patient name, DOB, MRN, raw findings text must never appear in logs |
| DICOM handling | PHI exposure | DICOM tags contain patient demographics; scrub before logging |

---

## Adding a New API Endpoint

1. Add the route handler in `backend/app/api/`. A login is required by default; add `require_radiologist_or_admin` or `require_admin` for the role
2. Put the logic into `backend/app/services/` and the Pydantic schema into `backend/app/schemas.py`
3. Write a test in `backend/tests/`
4. Update `docs/en/api/endpoints.md`
5. If the endpoint involves AI or report state: add an audit event

---

## Adding a New Frontend Component

1. Create the component in `src/components/<Category>/`
2. Put its texts into the translation files, German and English
3. If it has keyboard shortcuts: add them to `KeyboardShortcutsSheet.tsx` and update `docs/en/doctors/tastenkuerzel.md`
4. Test in dark mode and with keyboard navigation
5. If it interacts with a new API endpoint: add the API client function in `src/services/`

---

## Documentation

- **All user-facing changes** → update relevant `docs/en/` pages
- **DE translations** → update matching `docs/de/` pages (same filename)
- **New pages** → add to `mkdocs.yml` nav section + DE `nav_translations`
- **Build docs locally** to catch broken links:

```bash
pip install -r docs/requirements.txt
python3 -m mkdocs build --strict
```

See [i18n Guide](i18n.md) for translation workflow.

---

## Release Process

1. All features for the release merged to `main`
2. Move "Unreleased" in `CHANGELOG.md` to the new version and update `package.json`
3. Run a full test on a clean Docker environment
4. Tag: `git tag v0.X.Y && git push --tags`
5. Create GitHub release with changelog

---

## Related

- [Development Setup](setup.md)
- [Style Guide](styleguide.md)
- [Dependency Policy](dependencies.md)
- [Testing Guide](testing.md)
- [i18n Guide](i18n.md)
- [ASR Provider Guide](asr-providers.md)
- [QA Rules Guide](qa-rules.md)
