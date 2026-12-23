# Dependency-Policy

Wie Dependency-Updates geprüft werden, welche Upgrades bewusst zurückgehalten werden und warum eine grüne Pipeline allein kein Merge-Grund ist.

---

## Die entscheidende Regel

**Ein grüner CI-Lauf ist ein Indiz, kein Beweis.**

Die Checks von Radiolyze fangen die strukturellen Fehler ab: eine unauflösbare
Installation, einen umbenannten Export, einen kaputten Test. Sie fangen *nicht*
die Dependency ab, die sauber installiert, sauber typcheckt — und sich zur
Laufzeit anders verhält. Genau diese Form haben mehrere der unten
zurückgehaltenen Upgrades.

Vor dem Merge eines Dependency-Bumps ist zu klären, um welchen der drei Fälle es
sich handelt:

| Fehlerart | Erkannt durch | Beispiel |
|---|---|---|
| Installationskonflikt | `npm ci` / `pip install` | `@cornerstonejs/dicom-image-loader` v5 gegen core v4 |
| Typ-/API-Bruch | `npm run typecheck` | `react-resizable-panels` v4 hat seine Exports umbenannt |
| **Stille Verhaltensänderung** | **nichts** (bis #197 `src/lib/__tests__/utils.test.ts` ergänzt hat) | `tailwind-merge` v3 löst Tailwind-3-Klassen falsch auf |

Die dritte Zeile braucht einen Menschen.

---

## Was Dependabot konfiguriert ist zu tun

`.github/dependabot.yml` deckt sechs Ökosysteme wöchentlich ab: npm (`/`), pip
(`/backend`, `/services/segmenter`, `/docs`), GitHub Actions und die
Hook-Revisionen von pre-commit.

Zwei Mechanismen bestimmen, was ankommt:

**Gruppen** — Pakete, die sich nur gemeinsam auflösen lassen, kommen als ein PR:

- `@radix-ui/*` — 27 Pakete, die einander folgen
- `@cornerstonejs/*` **und `@kitware/vtk.js`** — core, tools und
  dicom-image-loader teilen eine Versionslinie, und core wie tools deklarieren
  vtk.js als *exakten* Peer; alle vier bewegen sich als ein PR oder keiner
  davon installiert
- `opentelemetry-*` — SDK (1.4x) und Instrumentation (0.6xb0) sind aneinander
  gepinnt; einzeln aufgeteilt ist jedes davon ein pip-Konflikt
- `ruff` / `mypy` / `pytest*` — Backend-Dev-Tooling
- Alle GitHub Actions

Eine Gruppe hält ihre Mitglieder in **einem PR**. Sie sorgt nicht dafür, dass
sie **zueinander passen**: Dependabot hebt jedes Mitglied auf sein eigenes
Neuestes, und ein exakter Peer *zwischen* zwei Mitgliedern ist keine Bedingung,
die der Mechanismus kennt. [#284](https://github.com/Radiolyze/Radiolyze/pull/284)
schlug Cornerstone 5.8.2 zusammen mit vtk.js 36.11.0 vor, während
`@cornerstonejs/tools@5.8.2` den Peer weiterhin auf 36.4.1 pinnte — der PR war
ein `ERESOLVE`. Was einen unpassenden Satz tatsächlich zurückweist, ist
`npm ci`: laut und bevor irgendein Test läuft, also die erste Zeile der Tabelle
oben. Siehe [#339](https://github.com/Radiolyze/Radiolyze/issues/339).

**Ignores** — bewusst zurückgehaltene Majors. Zu jedem existiert ein
Tracking-Issue; der Eintrag wird entfernt, wenn die Migration landet. Siehe
nächster Abschnitt.

---

## Bewusst zurückgehalten

| Paket | Gehalten auf | Blockiert durch | Issue |
|---|---|---|---|
| `eslint` | `<10` | Upstream: `eslint-plugin-jsx-a11y` unterstützt ESLint 10 nicht | [#196](https://github.com/Radiolyze/Radiolyze/issues/196) |
| `typescript` | `<7` | Upstream: `typescript-eslint` deklariert `typescript@>=4.8.4 <6.1.0` als Peer, 7 bräuchte `--legacy-peer-deps`. `react-i18next` erlaubt es seit 17 | [#337](https://github.com/Radiolyze/Radiolyze/issues/337) |
| `eslint-plugin-react-hooks` | `<7` | v7 schaltet die React-Compiler-Regeln scharf: 27 reale Render-Korrektheitsfehler, eine Migration statt eines Bumps | [#338](https://github.com/Radiolyze/Radiolyze/issues/338) |
| `@cornerstonejs/*` **und `@kitware/vtk.js`** | `<5.8` / `36.4.1` | 5.8 ändert, wie die Codecs ihre `.wasm` referenzieren, `scripts/bundle-cornerstone-worker.mjs` muss nachgezogen werden; vtk.js wird mitgehalten, weil der Peer exakt ist | [#339](https://github.com/Radiolyze/Radiolyze/issues/339) |

Die `<5`-Zeile für `@cornerstonejs/*` ist entfallen: [#195](https://github.com/Radiolyze/Radiolyze/issues/195)
hat die drei Pakete gemeinsam migriert. Der `<5.8`-Eintrag oben ist ein
*neuer* Halt aus einem anderen Grund, nicht der alte, der stehen geblieben
wäre. Dass dieselbe Paketfamilie drei Minors später erneut gehalten wird, aus
einer unabhängigen Ursache, ist der erinnerungswürdige Teil: der Imaging-Stack
ist die Stelle, an der das Dependency-Risiko dieses Repos tatsächlich sitzt.

`tailwind-merge` war der lehrreiche Fall und bleibt als Muster erwähnenswert,
auch wenn der Eintrag weg ist. Das v3-Release lässt den Tailwind-3-Support
fallen, deklariert aber keine `peerDependencies`, ist an keiner Stelle
typ-relevant, und kein Test prüfte die gemergte Klassenausgabe. Der Bump
installiert sauber, CI wird grün — und `cn()` hätte danach Klassenkonflikte in
der gesamten Komponentenbibliothek falsch aufgelöst: visuelle Regressionen ohne
erkennbaren Verursacher. Deshalb existierte ein Ignore-Eintrag und nicht bloß
eine Notiz „beim Review aufpassen".

Aufgelöst in [#197](https://github.com/Radiolyze/Radiolyze/issues/197):
`tailwindcss` und `tailwind-merge` sind in einem Commit gemeinsam auf ihre
Majors v4/v3 migriert. Auch die Lücke, die das unsichtbar machte, ist
geschlossen — `src/lib/__tests__/utils.test.ts` merged Klassenpaare, deren Namen
oder Syntax es nur in Tailwind 4 gibt (`outline-hidden`, `w-(--sidebar-width)`).
Ein `tailwind-merge`, das sie nicht kennt, behält beide Seiten des Konflikts und
lässt den Test scheitern, statt die Regression auszuliefern.

`pydicom` hatte im Segmenter dieselbe Form — als Muster weiterhin lehrreich,
auch wenn der Eintrag entfallen ist: `pydicom-seg` deckelte es auf `<3`, der
Writer-Import war lazy, und die Tests stubbten den Writer — ein pydicom-3-Bump
hätte den DICOM-SEG-Export zur Laufzeit zerlegt, während alle Tests grün
blieben. Gelöst in [#199](https://github.com/Radiolyze/Radiolyze/issues/199)
durch die Migration auf `highdicom`; der Test schreibt jetzt ein echtes SEG und
liest es zurück, sodass dieselbe Fehlerklasse einen Test bricht.

---

## Einen Bump reviewen

**1. Einordnen.**

- Patch oder Minor innerhalb des aktuellen Majors → die Checks unten reichen meist.
- Major → bis zum Gegenbeweis von einer Migration ausgehen. Zuerst die Release
  Notes auf einen Breaking-Changes-Abschnitt lesen, dann den Diff.
- Ein `>=`-Floor-Bump in `services/segmenter/requirements.txt` → das sind untere
  Schranken, keine Pins. CI und Dockerfile installieren ohnehin bereits das
  neueste Release; ein höherer Floor ändert, was *erlaubt* ist, nicht, was
  installiert wird.

**2. Die Checks laufen lassen, die die Änderung brechen kann.**

```bash
# Frontend
npm ci && npm run bundle:worker
npm run typecheck && npm run lint && npm run format:check
npm run test
npm run build          # findet Bundling-/Chunking-Regressionen, die typecheck nicht sieht

# Backend
cd backend
ruff check . && ruff format --check .
python -m pytest tests/ -v

# Segmenter
cd services/segmenter && python -m pytest tests/ -v

# Docs
python3 -m mkdocs build --strict
```

**3. Fragen, was keinen Test hat.** Die Bereiche, die CI nicht erreicht:

- **MPR, 3D und Segmentierungs-Overlay** — kein Test rendert sie. Der 2D-Viewer
  ist abgedeckt: `e2e/viewer-images.spec.ts` vergleicht die Pixel dekodierter
  Bilder. Jede Änderung an `@cornerstonejs/*` oder `@kitware/vtk.js` braucht für
  den Rest weiterhin einen manuellen Durchgang.
- **Gerendertes Styling** — `src/lib/__tests__/utils.test.ts` prüft, dass `cn()`
  Konflikte gegen die Utility-Namen des installierten Tailwind auflöst, und
  fängt damit ein `tailwind-merge` ab, das nicht zu `tailwindcss` passt. Was der
  Browser malt, prüft nichts; alles, was `tailwindcss`, `tailwind-merge` oder
  `class-variance-authority` berührt, braucht weiterhin ein visuelles Review der
  Hauptrouten in hellem und dunklem Theme.

**4. Riskante Bumps in einen eigenen Commit legen**, damit eine Regression
revertiert werden kann, ohne den Rest eines abgearbeiteten Backlogs aufzutrennen.

---

## Pins, die Beobachtung brauchen

Einige Versionen sind an mehr als einer Stelle gepinnt — oder an einer Stelle,
an der kein Check bemerken würde, dass sie veraltet:

| Pin | Wo | Absicherung |
|---|---|---|
| `ruff`, dreimal | `backend/requirements-dev.txt`, `services/segmenter/requirements-dev.txt` **und** `.pre-commit-config.yaml` | `scripts/check-ruff-pin-sync.sh`, läuft in CI |
| `@kitware/vtk.js` | `package.json` — **exakter** Peer von `@cornerstonejs/core` und `tools` | `npm ci` schlägt bei Abweichung fehl |
| Cornerstone-Worker-Pfad | `scripts/bundle-cornerstone-worker.mjs` greift auf `node_modules/@cornerstonejs/dicom-image-loader/dist/esm/` zu | `npm run bundle:worker` in CI |
| `adm-zip`, `fflate` | `overrides` in `package.json` — `dcmjs` und vtk.js pinnen verwundbare Versionen | `npm audit` in CI. Entfernen, sobald das Paket selbst eine behobene Version verlangt |
| torch / totalsegmentator | `services/segmenter/requirements.txt` — nur Floors, Segmenter-Images sind über Rebuilds hinweg **nicht** reproduzierbar | keine |
| `fast-simplification` | `services/segmenter/requirements.txt` — ein *optionales* trimesh-Extra, von dem `app/meshing.py` hart abhängt | `test_decimate_reaches_the_target_face_count` |

Die `ruff`-Zeile ist die unangenehme. Dependabot sieht die drei Pins über zwei
Ökosysteme und zwei Verzeichnisse — `pip` für jede `requirements-dev.txt`,
`pre-commit` für die Hook-Rev — und schlägt sie deshalb als getrennte PRs vor,
die Tage auseinander landen können. Dazwischen formatieren Hook und die beiden
CI-Jobs mit unterschiedlichen ruff-Versionen: Der Hook schreibt eine Datei um,
die die Pipeline anschließend ablehnt. **Die ruff-PRs gemeinsam mergen**; der
CI-Guard lässt den Build so lange fehlschlagen, wie zwei von ihnen
auseinanderliegen.

Beide Python-Dienste werden gelintet, mit demselben Regelsatz:
`backend/pyproject.toml` und `services/segmenter/pyproject.toml` tragen
identische `[tool.ruff]`-Abschnitte (line-length 100, `E,F,W,I,UP`,
`ignore = ["E501"]`, doppelte Anführungszeichen). Der Segmenter hatte bis #311
keinen — er war weder konfiguriert noch geprüft, seine Formatierung war das,
was das lokale ruff des jeweiligen Beitragenden produziert hat.

---

## Wenn ein Bump nicht landen kann

Nicht offen liegen lassen, damit er wöchentlich neu vorgeschlagen wird. Stattdessen:

1. Einen `ignore`-Eintrag in `.github/dependabot.yml` anlegen, auf den blockierten
   Bereich begrenzt (`versions: [">=3"]`), mit einem Kommentar, der das *Warum*
   festhält — nicht nur das *Dass*.
2. Ein Tracking-Issue öffnen: Blocker, Migrationsumfang und wie verifiziert würde.
3. Den Dependabot-PR mit Link auf das Issue schließen.
4. Die Zeile in die Tabelle oben aufnehmen.

Der Ignore-Eintrag wird in demselben PR entfernt, der die Migration durchführt.

---

## Verwandt

- [Contributing-Leitfaden](contributing.md)
- [Testing-Leitfaden](testing.md)
- `.github/dependabot.yml`
- `.github/workflows/ci.yml`
