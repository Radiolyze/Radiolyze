# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Entries before this file was introduced are not backfilled — see `git log`
for the full history.

## [Unreleased]

### Security

- **Breaking for existing deployments.** `ADMIN_PASSWORD` is now a required
  variable, all published ports listen on `127.0.0.1` until opened with
  `FRONTEND_BIND`, `ORTHANC_HTTP_BIND` or `ORTHANC_DICOM_BIND`, and everyone
  has to log in again once. See `docs/en/admin/deployment.md`.
- The `/dicom-web` proxy (nginx and Vite) forwards only read requests on
  DICOMweb paths and only for logged-in users. It used to add Orthanc's
  credentials to any request.
- Every API route needs a session except the health check, login and logout.
  Segmentation jobs, inference status, training stats, QA rules, guidelines
  and prompts used to answer without one.
- Passwords can be changed, reset by an admin, and accounts disabled; each ends
  the sessions that are already open, WebSocket handshakes included. New
  passwords need at least 12 characters.
- `image_paths` is limited to the allowed directories. A neighbour such as
  `/data/images-secret` passed the check, and "generate impression" had none (#332).
- **Changed:** pseudonyms in training exports are keyed. The formula was public, so
  anybody who knew an id could find that patient in a dataset. By default each
  export has a random key and stands alone; set `PSEUDONYM_KEY` if exports must
  match each other. Notes, in which a name may stand, are left out. Treat datasets
  exported before as identifiable.
- No open high or critical advisories in the npm packages, and CI now fails on new
  ones. `zod` and `@hookform/resolvers`, which nothing used, are gone.
- `python-jose` replaced by `PyJWT`; OpenTelemetry updated past its advisory.

### Clinical safety

- **Changed default:** a failing AI model now fails the job. Before, a random
  mock finding was written to the report under the real model's name, also with
  the GPU overlay. `VLLM_FALLBACK_TO_MOCK` and `MEDASR_FALLBACK_TO_MOCK` default
  to `false`. Mock text is stored under a `mock-…` model name and flagged in
  the report panel. Rows written before this keep the wrong name:
  `SELECT id, report_id FROM inference_jobs WHERE metadata->>'provider' = 'mock'`.
- Lengths in the viewer use the pixel spacing from the DICOM header. A 1 mm
  placeholder used to override it, so at 0.7 mm spacing a 70 mm distance read as
  100 mm. Images without spacing are measured in px. Drawn training annotations
  are converted to pixels, the unit the exports expect.
- Report text keeps comparisons such as "<5 mm … >10 mm". Everything between
  `<` and the next `>` used to be deleted on save. The PDF export escapes such
  text instead of failing on it.
- A status event no longer replaces the unsaved draft with the last fetched
  version, nor resets the viewer to the first series.
- **Changed:** a finalized report can no longer be edited, by nobody and no
  background job. Corrections are signed addenda, shown in the UI and in the PDF
  and SR exports. Needs the migration `0006_report_addenda`.
- **Changed:** the logged-in user signs. A name in the request only counts with
  `AUTH_REQUIRED=false`; `PATCH` no longer accepts `finalized`. Sign-off runs the
  QA checks on the saved text and refuses an empty findings or impression. The
  dialog shows the patient and the text. Bulk approval signs as the user too,
  not as "Batch".
- **Changed:** AI text is a suggestion until someone saves it. The worker used to
  write it into the report by itself, over text typed in the meantime.
- **Changed:** a user can sign only a report they have opened in its current
  version, in bulk and one by one. The backend checks it, so API clients have to
  call `POST /reports/{id}/views` first. Needs the migration `0007_report_views`.
  Bulk approval lists the reports and the signer, and no longer includes
  selected reports that a filter hides.
- **Changed:** the AI no longer starts by itself when the impression is empty, and
  its result only fills empty fields. Where text exists, the AI Analysis section
  offers to append the suggestion or to replace the text, with undo. The unused
  "Auto-generate impression" setting is gone.
- Saving stores the impression as well. Its "Save" button only closed the editor,
  and saving the findings discarded the edited impression, so corrections were
  never stored and the uncorrected text was signed.
- Saving and signing name the version they are based on. Changes made by someone
  else are shown instead of overwritten.
- AI results, dictations and saves stay with the report they were started for.
  After a switch they used to land in the next patient's. A job is refused if its
  images belong to another study than its report.
- Reopening a report shows the text saved last, not the one from when the
  worklist was loaded.
- Every organ in the 3D view has its own id. The ids came from a random hash, so
  two organs could share one and show each other's model, name and volume.
  Segmentations made before this are not corrected; run them again.
- **Changed:** segmentation orders slices along their own normal and measures the
  slice distance, so volumes are right in sagittal, coronal and oblique series.
  Series without a regular grid (missing or uneven slices, tilted gantry,
  multi-frame) fail with the reason instead of giving a wrong volume. Volumes
  made before this are not corrected.
- The 3D view no longer keeps the model of the previous series or patient.
- An AI box is drawn only on the image it was made for, and at the right place
  with zoom, pan and images that are not square. It used to be on every image. A
  new run on an image replaces its boxes.
- The prompt for volume analysis names the real slice order. It said superior to
  inferior while the slices were sent the other way round.
- Images whose last pixel byte looked like a line end or a hyphen lost it in the
  segmenter.
- Comparison: scrolling, zoom, position and window are linked, in both
  directions. The options had no effect or the wrong one.
- Changing the window no longer goes back to the first image, and an evidence
  image can be scrolled away from.
- **Changed:** a report with a critical finding can only be signed once somebody
  has acknowledged it, in bulk as well. The warning existed in the code, but no
  screen showed it. The backend checks the saved text when signing, so API
  clients have to acknowledge too. Nobody is notified; informing the referring
  physician stays with the radiologist.
- Critical findings are recognised by their synonyms ("Lungenarterienembolie",
  "Subarachnoidalblutung", "Hirnblutung"), and "Kein Pneumothorax" is none.
  Checking again no longer repeats alerts. The logged-in user acknowledges, not
  a name in the request.
- "Analyze frame" sends the model a picture. It sent the address of the raw pixel
  data, which a vision model cannot read.
- An AI job whose images cannot be fetched from the PACS fails with the reason.
  It used to stay "queued" forever. This and the next point only affect API
  clients that send `image_refs` without `image_urls`.
- `frame_index` counts from 1, as documented. The worker added 1 and fetched the
  next image, or none.
- The prompt settings work again. `GET /api/v1/prompts` always answered 500, and
  the comparison prompt could not be edited.
- Changing the geometry of an annotation is saved. It was dropped without a word.
- **Changed:** only signed reports are stored in the PACS. Every export used to add
  another copy, drafts included. The same text is now stored once, an addendum
  as a new object of the same series. The app says whether the report arrived.
- The exported DICOM SR can be read by other systems. Its content was one level too
  deep, the study date was the day of the export, and the patient's name was
  missing. Copies stored before stay in the PACS and are not corrected.
- **Changed:** your own QA rules are checked in addition to the built-in ones. One
  active rule used to switch those off, even a rule for critical findings.
- The QA status of a report is about its saved text. A check of any other text
  could set it.
- The worklist shows the newest studies first, says how many there are and loads
  older ones on request. It showed 25 studies picked by the PACS, not the newest,
  without a word. The same applied to prior studies beyond the twelfth.
- Studies show their description, and their modality also if it is not one of
  seven known ones. A mammography, or an MR with a stored report, was shown as
  "CT", and a study without a date as taken today.
- The batch list shows "—" for a study that the PACS does not have, not an
  invented record number, modality and date. It says when older reports are
  missing.
- **Changed:** the training export puts all images of a patient on one side. Images
  of the same study were in both the training and the validation data, which made
  a model look better than it is. Datasets exported before should not be used to
  judge a model.

### Audit and operations

- **Changed:** `POST /api/v1/audit-log` only accepts `report_opened` for an
  existing report. Any client could write any event with any date and the source
  "api" before, an approval included.
- Changes to annotations are recorded; the events were never committed. So are
  logins (also refused ones), logouts, new accounts, training exports and changes
  to QA rules.
- **Changed:** the actor of AI jobs, QA checks, dictations, segmentations, peer
  reviews, prompts and annotations is the logged-in user. It was "system",
  "current-user" or whatever the request said. Older events stay as they are.
- **Changed:** radiologists see only the events of reports and studies; logins
  and accounts are for admins. The history shows names instead of ids.
- **The documented backup did not work:** it named a service and a database that
  do not exist. `scripts/backup.sh` and `scripts/restore.sh` replace it and are
  tested in CI. If you followed the old guide, check whether you have a backup.
- Long segmentations no longer count as failed. The calculation kept the
  segmenter from answering, so its status requests timed out. It now runs in a
  process of its own; one that runs out of memory says so and leaves the service
  alone.
- **Changed:** segmentations have their own queue and the new service
  `worker-segmentation`. AI jobs used to wait for them, failed after ten minutes
  in the queue, and ran afterwards all the same. See `docs/en/admin/deployment.md`
  if you use a compose file of your own.
- Failed jobs are really tried again. The worker lacked the scheduler for the
  retries, so a job that failed once stayed "queued". An unsuitable series, too
  little memory and a timeout fail at once instead.
- The browser waits for an AI job as long as the backend works on it. It gave up
  after two minutes, or as soon as the report was saved meanwhile.
- Deleting a running segmentation stops the calculation.
- **New:** `docker/compose/prod.yml` for production: the built web app behind
  nginx with HTTPS, services that start again by themselves, limited logs, no demo
  studies. See `docs/en/admin/deployment.md#production`.
- **Removed:** `docker/compose/tls.yml`. It passed everything on to the
  development server, which refuses foreign host names. Use `prod.yml`.
- The production image shows studies. Without a variable set while building, it
  asked every workstation for `localhost:8042`. It also lost the headers for web
  workers, and kept asking the old address after the backend was recreated.
- Request limits count per user instead of per address, and logins per account
  and address. Behind a proxy all users shared five login attempts a minute.
- Settings from `env.example` reach the containers. About 25 of them had no effect
  in Docker, among them `JWT_EXPIRE_MINUTES` and `RATE_LIMIT_DEFAULT`.
- With the GPU overlay, MedASR is asked for under the name it is served as.
- The GPU images of the segmenter can be built again, and the ROCm overlay no longer
  asks for the NVIDIA driver.
- `scripts/smoke-backend.sh` logs in. It had failed since the API needs a session.
- CI runs the backend tests on Postgres instead of SQLite.
- `.env` and `certs/` are kept out of the images, and `certs/` out of git.

### Added

- `category` (`pathological` / `anatomical` / `other`) on every localization
  finding (#298): requested in both localize prompts, validated on
  `FindingBoxOutput`, and carried through the job metadata into `FindingBox` in
  the frontend. `AIFindingsOverlay` colours each box by it instead of by a
  substring match over the label, and names it in the box's `<title>` so the
  classification is not carried by colour alone. Anatomy mode defaults a box
  the model left uncategorized to `anatomical`; a value outside the set drops
  to "uncategorized" rather than taking the finding down with it.
- `i18next/no-literal-string` as a lint guard over `src/components/**` and
  `src/pages/**` (#117), plus `eslint-plugin-i18next` as a devDependency — the
  rule the issue asks for. A warning, not an error: it also reports product
  names, unit symbols and the shortcut hints in `<kbd>`, and a blocking rule
  would have landed with a wall of suppressions. `jsx-only` mode, so the six
  attributes a user reads (`placeholder`, `title`, `alt`, `aria-label`,
  `label`, `subtitle`) are checked alongside JSX text; template literals count
  as display copy; `<kbd>`, `<code>` and `<Trans>` children do not. 218
  findings before, 100 after.
- A contract test over the unions the new viewer keys are indexed by: a VRT
  preset, MPR plane, slab mode or annotation category added without a matching
  translation fails `src/i18n/__tests__/resources.test.ts` instead of rendering
  a raw key to the user.
- `docs/{en,de}/development/i18n.md` gains three sections: why a label table in
  a type module cannot be translated in place, `i18n.t` versus
  `useTranslation` for strings outside the render path, and what the guard
  reports and how to answer a warning.
- `AGENTS.md` gains a "Claiming Work" section. Nine of ten PRs opened on
  2026-09-03 were duplicates — five runs split `inference_clients.py`, five ran
  the same i18n sweep, all within six minutes — because there was no way to
  claim an issue and every run found the same one unclaimed.

- `src/lib/__tests__/utils.test.ts`: the first test to assert on merged class
  output (#197). Each case merges a pair whose winning class only exists in
  Tailwind 4 — `outline-hidden`, `w-(--sidebar-width)`, `backdrop-blur-xs` — so
  a `tailwind-merge` that predates them keeps both sides of the conflict and
  fails here, instead of shipping a silent visual regression as the dependency
  policy describes.
- WebSocket heartbeat and idle disconnect (#106). `/api/v1/ws` sends
  `{"type":"ping"}` after `WS_HEARTBEAT_INTERVAL_SECONDS` (default 30) of
  silence and closes with code **4408** after `WS_IDLE_TIMEOUT_SECONDS`
  (default 120). Before this, the endpoint sat in an unbounded `receive_text()`
  loop: a half-open socket was noticed only when a broadcast happened to fail,
  and never at all on a connection nothing was broadcast to, so dead
  connections accumulated in the connection manager. A client-sent `ping` is
  answered with `pong`, so either side can drive the exchange, and `0` disables
  either half. `wsClient` answers server pings automatically and keeps
  heartbeat frames out of the application's message handlers.
- `e2e/workflow.spec.ts`: end-to-end coverage of the core clinical workflow —
  study selection, AI findings, QA and finalize (#116). Eight specs drive the
  real workspace through a network-level backend stub (`e2e/support/`), so the
  app's DICOMweb mapping, inference polling and report state all run unmodified
  without Postgres/Redis/Orthanc/vLLM. Each spec asserts both what the user
  sees and the request the UI produced.
- `docs/en/development/dependencies.md` (and the DE mirror): the dependency
  policy — which majors are held back and why, how a bump is reviewed, and the
  pins that live outside Dependabot's reach.
- `scripts/check-ruff-pin-sync.sh`, run in CI: fails the build when the `ruff`
  pin in `backend/requirements-dev.txt` and the `ruff-pre-commit` rev in
  `.pre-commit-config.yaml` drift apart. Dependabot proposes them as two
  separate PRs, so they have to be merged together.
- A `pre-commit` Dependabot ecosystem, so hook revisions in
  `.pre-commit-config.yaml` are kept current instead of silently rotting.
- `src/components/ui/__tests__/resizable.test.tsx`: pins the
  react-resizable-panels contract the resizable wrapper is built on, so a
  future rename fails a test instead of silently dropping the handle.
- `src/pages/__tests__/Training.test.tsx`: renders the training export page in
  both languages and across a language switch. It also asserts the export
  hint's manifest path reaches the DOM inside a `<code>` element — `<Trans>`
  resolves tag names against its `components` map, and a name with no match
  renders as literal text, which a test on the resource string cannot see.
- The i18n guide documents `<Trans>` for markup inside a sentence, and how to
  pin a dynamic key with a test over every possible value. Its namespace table
  and file listing now include the `training` namespace.
- The DICOM SEG round-trip test writes a real SEG and reads it back through
  highdicom, comparing the decoded label map voxel-for-voxel with the input,
  plus cases for a slice-count mismatch and a source series stripped of the
  type 2 attributes highdicom requires. The previous test stubbed the writer or
  skipped when it was missing — the exact shape of failure #199 describes.
- `env.dev`: the local-sandbox credentials that used to be compose defaults.
  `cp env.dev .env` restores the flag-free `docker compose up --build` flow for
  development; the values match what existing dev volumes were initialised
  with, and its `JWT_SECRET_KEY` is deliberately the literal the backend
  rejects in production/staging.
- `src/lib/date.ts`: the date and time formatting helpers, moved out of
  `src/data/mockData.ts` (which is mock fixtures, not utilities) and extended
  with `formatShortDate`/`formatDateTime`. Every helper formats in the language
  the UI is currently showing and returns `—` for unparseable input (#117).
- `src/hooks/useDateFormat.ts`: those helpers bound to the active language, so a
  component re-renders and reformats its dates when the language changes.
- `src/i18n/__tests__/resources.test.ts`: asserts that the German and English
  resources carry the same keys in every namespace, so a translation added to
  one language cannot silently go missing in the other.
- `src/services/__tests__/apiClient.test.ts`, `reportClient.test.ts` and
  `authClient.test.ts`: the first tests for the service clients — request and
  query building, the retry/backoff on 502/503/504, the 401 path that clears
  the cached user and redirects, `content-disposition` filename parsing in the
  export paths, and the SSE parsing behind `streamImpression` (#115).
- A coverage gate: `npm run test:coverage` runs the frontend suite with
  `--coverage` and the frontend CI job now runs it instead of a bare `vitest`.
  The thresholds in `vitest.config.ts` are a floor just under current coverage,
  so a regression fails the build; they count every file under `src/` rather
  than only the ones a test imports (#115).

- `src/hooks/reporting/__tests__/`: 43 tests for the three hooks split out of
  `useReport` — the persisted-vs-in-memory edit paths, the inference runner's
  status transitions and failure handling (including that a 4xx is not masked by
  the impression fallback), and that a failed QA run warns rather than breaking
  the editor. The report lifecycle had no tests at all before (#115, #120).
- `src/components/RightPanel/__tests__/GuidelinesPanel.test.tsx`: pins the
  panel's search behaviour — nothing fetched while collapsed, the findings
  context used as the opening search, one request per settled search term
  rather than one per keystroke, and previous hits kept on screen while the
  next search is in flight (#113).

### Deprecated

- The `?token=` query parameter on `/api/v1/ws` (#106). Browsers authenticate
  with the HttpOnly auth cookie; the query parameter writes the JWT into proxy
  and access logs. It keeps working for non-browser clients, but every use is
  now logged as a warning naming the user and client address, and a deployment
  whose clients have migrated can reject it with `WS_ALLOW_QUERY_TOKEN=false`.

### Changed

- Four `ignore` entries in `.github/dependabot.yml`, closing out the bumps that
  cannot land: `typescript >=7` (#337), `eslint-plugin-react-hooks >=7` (#338),
  and `@cornerstonejs/* >=5.8` together with `@kitware/vtk.js >36.4.1` (#339).
  `docs/en/development/dependencies.md` prescribes exactly this — an ignore
  entry, a tracking issue and a table row — and the three PRs had been closed
  without it, so Dependabot would have re-proposed all of them the following
  week. vtk.js is held only because Cornerstone is: with `@cornerstonejs/*`
  pinned below 5.8, the group would otherwise offer a vtk.js-only bump every
  week, and each one would be an `ERESOLVE` against the exact peer.
- The dependency policy's claim that grouping `@cornerstonejs/*` with
  `@kitware/vtk.js` means "the four cannot be proposed apart" is corrected, in
  both language versions, along with the same assurance in the group's comment
  in `.github/dependabot.yml`. They were not proposed apart in #284 — they were
  proposed *together at mutually incompatible versions*, because Dependabot
  lifts each group member to its own newest release and an exact peer between
  two members is not a constraint it models. What rejects a mismatched set is
  `npm ci`, not the grouping. The distinction matters to whoever reviews the
  next imaging bump believing the group has already ruled it out.
- `docs/de/development/dependencies.md` had drifted from the English original
  beyond the passage above: it still listed `@cornerstonejs/* <5` as actively
  held back, though #195 resolved and removed it, and its group list omitted
  `@kitware/vtk.js` entirely.

- `recharts` 2.15.4 → 3.10.1. Recharts 3 splits the props a `<Tooltip>` or
  `<Legend>` element accepts from the props their content renderers receive:
  `payload`, `label`, `active` and `coordinate` are read from chart context and
  `Omit`'d from `TooltipProps`, and `LegendProps` drops `payload`,
  `verticalAlign` and `layout` the same way. `src/components/ui/chart.tsx` read
  all of them off the element props, so it now uses `TooltipContentProps` and
  `DefaultLegendContentProps` instead. `Tooltip` also stopped being generic, so
  its `formatter` receives `ValueType | undefined` rather than a `number` the
  call site can annotate — the two formatters in `src/pages/Monitoring.tsx`
  narrow with `Number()`, which is identity for the numeric series they plot.
  `DataKey` gained a function form that is not a valid React key, hence the
  `String()` around it in the tooltip item list.

  The bump also rewrites what recharts brings with it: `lodash`, `prop-types`,
  `react-smooth`, `react-transition-group`, `recharts-scale`, `dom-helpers`,
  `fast-equals`, `loose-envify` and `object-assign` leave the tree, and
  `@reduxjs/toolkit`, `react-redux`, `redux`, `redux-thunk`, `reselect`,
  `immer` and `es-toolkit` arrive — recharts 3 keeps its chart state in a Redux
  store. That is a change of dependency surface rather than of API, and it is
  the whole of the lockfile diff. The built `recharts` chunk is 347.84 kB
  (98.77 kB gzipped).
- `src/pages/Monitoring.tsx` exports `SnapshotChart`, and
  `src/pages/__tests__/SnapshotChart.test.tsx` covers it. It was the only
  recharts consumer in the tree and had no test of any kind, so the upgrade
  above could have changed what the monitoring page draws without an assertion
  noticing — which is precisely the "silent behaviour change" row of the
  dependency policy's table. Four of the six tests were written against
  recharts 2 and confirmed green there before the bump, so they pin behaviour
  that survived the migration rather than the shape recharts 3 produces; they
  assert on `<text>` contents and `.recharts-line-curve` because recharts 3
  renamed the axis classes and, under jsdom, renders dot elements recharts 2
  did not. The remaining two open a tooltip with `defaultIndex` to exercise the
  formatters the migration changed, and are necessarily recharts-3-only.
  `ResponsiveContainer` is stubbed with fixed dimensions throughout: jsdom
  reports zero for every measurement, so the real one renders an empty div.
- `src/components/ui/chart.tsx` is imported by nothing — it is vendored
  shadcn-ui boilerplate, and `src/pages/Monitoring.tsx` uses recharts directly.
  It is fixed rather than deleted because `npm run typecheck` covers it either
  way, but that is why the eight type errors it produced had no runtime
  counterpart.

- `backend/app/api/training.py` (752 lines) is routes only (218), with the
  dataset formats, the ZIP writer and the DICOMweb frame fetch moved to
  `backend/app/services/training_export/` (#293). One module per export format
  — COCO, HuggingFace, Radiolyze — each owning both its dataset shape and the
  README that documents it, plus `images.py` for how a rendered frame is
  addressed, listed and fetched, and `archive.py` for the split and the parts
  all three share. Behaviour-preserving apart from two README corrections noted
  below; the four endpoints, their filters, status codes and archive members
  are unchanged and now covered by 20 tests where there were none.
- The LoRA snippet in the Radiolyze export's README is runnable. It carried
  `from ..utils.time import IsoDateTime` — a relative import of this repo,
  inside a script handed to whoever unpacks the archive — and used
  `torch.bfloat16` without importing `torch`. The "Data Capture" note appended
  when `includeImages` is set was three near-copies; it is one constant, so the
  COCO variant loses the word "bereits" and matches the other two.
- `services/segmenter` is linted in CI (#311). The job ran `pytest` only, and
  the two ruff pre-commit hooks were scoped `^backend/`, so nothing checked the
  service from either side — 25 findings against ruff's defaults had
  accumulated unnoticed while the backend's own gate was green. The service now
  carries a `pyproject.toml` mirroring `backend/pyproject.toml` (line-length
  100, `E,F,W,I,UP`, `ignore = ["E501"]`, double quotes) rather than running on
  the defaults, so both Python services are held to one style; `ruff check .`
  and `ruff format --check .` run in `segmenter-test`; the hooks match on
  `^(backend|services/segmenter)/`. The 13 findings and 8 reformatted files
  that the shared config produced are a separate, purely mechanical commit
  ahead of the gate, so the first red run cannot be an unrelated PR's.
- `scripts/check-ruff-pin-sync.sh` covers the third `ruff` pin, in
  `services/segmenter/requirements-dev.txt`, and fails when any two of the
  three disagree. Dependabot sees them through two ecosystems and two
  directories, so the bumps arrive as separate PRs that have to be merged
  together; the segmenter's pip entry gains the backend's `python-dev-tools`
  group for the same reason.
- `SCHEMA_VERSION` 1.2 → 1.3, for the finding category. The version is stamped
  into every stored job's metadata and is the only thing separating a finding
  with no category because the field did not exist from one the model declined
  to classify.
- The keyword lists in `AIFindingsOverlay` are demoted to a fallback for
  findings stored before the category existed, and documented as closed while
  the model's output is not: "Pneumothorax", "Kardiomegalie" and "Spiculae" are
  in neither list and were coloured neutral without a word about it.
- The remaining user-visible strings resolve through i18next (#117). Two parts
  of the issue's scope turned out to be understated: `VRTToolbar` held twelve
  German literals rather than the two listed (the earlier count came from an
  umlaut search, which misses German words that have none), and the larger half
  sat outside components entirely — the toasts and error strings in
  `useWorkspaceInference`, `useReportActions`, `useQaChecks`,
  `useReportStatusSync`, the four viewport hooks and `services/cornerstone.ts`.
  Those are what an English-speaking user actually hit, and they resolve through
  `i18n.t` now, mostly against keys `errors.json` already had. Measured across
  `src/` excluding locales, tests and `mockData.ts`: 56 German literals before,
  14 after, and those 14 are `t(key, fallback)` call sites plus the keyword list
  tracked as #298.
- `src/types/{vrt,mpr,annotations}.ts` carry ids instead of display text; the
  words are resolved at the render site (#117). A module-level table is
  evaluated once at import, so a string there is fixed in whatever language it
  was written in and does not follow a language switch. Two duplications fell
  out with it: `SLAB_BLEND_MODE_LABELS` and an independently maintained
  `blendModes` list in `MPRToolbar` collapse into one `SLAB_BLEND_MODES`, and
  `SLAB_THICKNESS_PRESETS` no longer spells its millimetre values out twice.
- `ruff` 0.16.1 → 0.16.4 and `mypy` 2.3.0 → 2.3.1, both pins in one commit.
  `ruff` is pinned in `backend/requirements-dev.txt` and in
  `.pre-commit-config.yaml`, Dependabot proposes them from two ecosystems, and
  `scripts/check-ruff-pin-sync.sh` fails on each of the two PRs individually —
  so neither could ever go green alone (#287, #270).
- The coverage thresholds in `vitest.config.ts` are re-anchored from 11/26/32/11
  to 34/28/33/34, roughly a point below the measured 35.03/29.11/34.73/35.46. A
  floor two thirds below actual is not the ratchet #115 describes: two thirds of
  the coverage could have disappeared without the job noticing.

- `tailwindcss` 3.4 → 4.3 and `tailwind-merge` 2.6 → 3.6, in one commit
  (#197). They share a version line in one direction only: tailwind-merge v3
  drops Tailwind 3 support but declares no `peerDependencies`, so bumping it
  alone installs cleanly, type-checks cleanly, and leaves `cn()` resolving
  class conflicts against a table that no longer matches the CSS — visual
  regressions with a green pipeline. Both Dependabot ignore entries are gone
  now that neither is held back.
  - The configuration is CSS-first: `tailwind.config.ts` is replaced by
    `@theme` in `src/index.css`, `darkMode: ["class"]` by
    `@custom-variant dark`, and the component classes by `@utility` (which
    keeps the emit-only-if-used behaviour the components layer had).
  - The PostCSS pipeline is `@tailwindcss/postcss`, and the `@tailwind`
    directives are `@import "tailwindcss"`.
  - Utilities renamed by v4 were migrated across 55 files — `outline-none` →
    `outline-hidden`, `shadow-sm` → `shadow-xs`, `shadow` → `shadow-sm`,
    `backdrop-blur` → `backdrop-blur-sm`, `bg-gradient-*` → `bg-linear-*`,
    `flex-shrink-0` → `shrink-0`, `break-words` → `wrap-break-word`,
    `w-[--var]` → `w-(--var)`, `!p-0` → `p-0!` — plus the variant-order flip
    that v4 applies left-to-right (`group-[.destructive]:hover:` →
    `hover:group-[.destructive]:`).
  - Five behaviour changes are compensated for rather than accepted, each of
    which type-checks and tests clean and shows up only on screen:
    - v4's preflight makes the default border colour `currentcolor` instead of
      gray-200; a compatibility rule keeps the v3 default on pseudo-elements
      (the design system's own `* { @apply border-border }` still wins for
      real elements, as before).
    - v4's preflight dropped `button { cursor: pointer }`, which would have
      cost every button in the app its pointer cursor. The existing
      `button:not(:disabled)` base rule carries it now.
    - `space-y-*` moved the gap onto the earlier sibling as `margin-block-end`,
      which a vertical margin on an inline box does nothing with — so all 18
      form groups where a `<Label>` sits above its input silently lost 8px.
      `src/index.css` redefines `space-y-*` on v3's selector.
    - v4's default line heights are unitless ratios where v3's were lengths,
      so a `text-[10px]` label inside a sized ancestor recomputed its line box
      from 24px down to 15px. The `--text-*--line-height` theme variables are
      pinned to v3's values.
    - Tailwind's utilities now live in a real `@layer`, and unlayered CSS beats
      a cascade layer regardless of specificity — so Sonner's runtime-injected
      stylesheet started winning over the toast's own `classNames`, rendering
      a light toast on the dark UI. `sonner.tsx` sets Sonner's `--normal-*`
      variables inline instead.
  - `components.json` no longer names a Tailwind config file; the shadcn CLI
    reads the CSS-first configuration.
  - Two differences are accepted rather than compensated for, both intended v4
    behaviour: its preflight zeroes the browser's default 1px `th`/`td`
    padding (invisible here — every table cell sets `px-4` inside a fixed-height
    row), and the default colour palette moved from sRGB hex to OKLCH, which
    shifts the 99 default-palette utilities in `src/` (`text-yellow-400` and
    friends) by an imperceptible amount on sRGB displays and makes them
    slightly more vivid on wide-gamut ones. The design system's own colours are
    `hsl(var(--…))` throughout and are untouched.
- TypeScript now compiles under full `strict` (#124). `tsconfig.app.json` had
  `strict: false` with `strictNullChecks` added back on top, while `AGENTS.md`
  documented the project as running in strict mode — the two disagreed. The
  remaining flags turned out to cost exactly one error to enable, so the
  documentation was right and the config is now what it described.
  `noImplicitAny` and the redundant `strictNullChecks` override are gone from
  both `tsconfig.app.json` and the root `tsconfig.json`. `noUnusedLocals` and
  `noUnusedParameters` stay off: they are not part of `strict`, and ESLint
  already enforces them.
- `useViewerReset` declares `setActiveTool` as `(tool: ViewerToolId) => void`
  rather than `Dispatch<SetStateAction<ViewerToolId>>`. It only ever sets a
  literal, never an updater function, and the narrower type is what lets
  `DicomViewer` — whose state is the wider `AllToolId` — pass its setter
  without the `as` cast it needed before. That cast was what
  `strictFunctionTypes` flagged.
- The impression and QA route groups moved out of `app/api/reports.py` into
  `ImpressionService` and `QAService` (#123), continuing the service-layer
  migration one route group at a time. `reports.py`: **820 → 696 lines**. The
  handlers keep what the existing pattern leaves with them — status-code
  translation and the WebSocket broadcasts — while the model call, the audit
  provenance (`input_hash`, `output_summary`, image metadata), the report
  write-back and the QA rule selection now live in separately testable
  services. `ImpressionService` is deliberately distinct from
  `InferenceService`: that one enqueues RQ jobs, this one calls the model
  inline. No behaviour change.
- `services/exceptions.py` gains `UpstreamError`, for a dependency failing
  rather than the request being wrong. It is what the impression endpoint's
  502 is raised from, so the service no longer has to know HTTP status codes
  to report an unreachable model.
- `src/pages/History.tsx` (600 lines) is split along the same lines as
  `Batch.tsx` (#120): the audit-event mapping moves to
  `src/services/auditMapping.ts`, fetching and study-lookup enrichment to
  `useAuditLog`, the filters and stats to `useHistoryFilters`, and the markup to
  `HistoryStatsGrid`/`HistoryFilterBar`/`HistoryTimeline`, leaving the page at 66
  lines that compose them. Behaviour is unchanged; what the split buys is that
  the metadata fallback chains, the study enrichment and the date grouping are
  now pure functions with tests, where before they could only be reached by
  rendering the page.
- The last three hand-rolled fetchers in the `ReportWorkspace` path —
  `useDicomWebQueue`, `usePriorStudies` and `usePriorReports` — fetch through
  react-query instead of a `useEffect` + `useState` triple with its own
  cancellation flag (#113). Their exported signatures are unchanged, so every
  caller is untouched; what changes is that the requests now get the
  `QueryClient` defaults from `src/App.tsx` (30 s `staleTime`, one retry, no
  refetch-on-focus), are deduplicated across components, and are cached.
  Concretely: the study queue no longer loads exactly once per mount, and the
  prior-study/prior-report queries are keyed on the patient rather than on the
  study or report, so moving between a patient's studies re-filters cached data
  instead of re-querying Orthanc and re-resolving every series. This was the
  work #113 deferred to the `useReport` split, which has since landed.
- `useReport` (556 lines) is split into three focused hooks — `useReportMutations`
  (findings/impression/approval round trips), `useInference` (queue an AI job and
  merge its result) and `useQaChecks` — with `useReport` left as their
  composition (#120). Its return type is unchanged, so `ReportWorkspace` and
  every other caller is untouched. `generateImpression` and `analyzeImages` were
  ~110 lines of near-identical code and now share one runner. This is the split
  #113 and #115 both defer their remaining work to.
- A failed inference marks the report `inferenceStatus: "failed"` on a 4xx as
  well, where `generateImpression` previously left the previous status in place
  because the early-return for client errors sat above the status write.
  `analyzeImages` already behaved this way; both paths now agree.
- The `e2e-frontend` CI job blocks instead of running with
  `continue-on-error` (#116). It was advisory while the suite only proved that
  Playwright starts; now that it covers the core workflow and stubs every
  backend response, a failure is a regression rather than an unavailable
  service. The per-test timeout moves to 60s, since the inference specs wait
  out the WebSocket-to-polling fallback.
- Every timestamp column is `timestamptz` instead of a `String` holding ISO
  text (migration `0005_timestamps`, #102). Range queries and `ORDER BY` are
  now temporal rather than lexicographic — the old comparison only agreed with
  chronological order while every value was UTC, zero-padded and
  same-precision, so a single row written with a `+02:00` offset sorted wrong
  and drift windows counted it in the wrong period. Values are written with
  `app.utils.time.utc_now()` and read back timezone-aware in UTC on both
  PostgreSQL and SQLite. The API contract is unchanged: response timestamps
  are still ISO-8601 strings with an explicit `+00:00` offset.
- `utc_now()` moved from `app/mock_logic.py` to `app/utils/time.py` and returns
  a `datetime` rather than a string. Every timestamp write in the backend goes
  through it (#102).
- `GuidelinesPanel` and `PromptSettings` fetch through `@tanstack/react-query`
  instead of `useEffect` plus hand-rolled loading/error state, so both get the
  retry, caching and request dedup the rest of the app already had (#113).
  `GuidelinesPanel` no longer fires a second search immediately after the first
  one lands, and `PromptSettings` keeps unsaved edits as overrides on top of
  the server state, so a background refetch cannot overwrite what someone is
  typing.
- The user-facing text in `GuidelinesPanel` goes through i18n rather than German
  literals (#117).
- The segmenter's DICOM SEG writer moved from the unmaintained `pydicom-seg`
  to `highdicom`, lifting the `pydicom<3.0` ceiling (now `>=3.0.2,<4`) and
  removing the matching Dependabot `ignore` entry (#199). The public surface of
  `app/dicom_seg.py` is unchanged; the dcmqi-style JSON template gave way to
  `SegmentDescription` objects, and the retired SRT codes (`T-62000` and
  friends) are now current SCT codes. The segmenter's `/health` payload reports
  `highdicom_version` in place of `pydicom_seg_version`.
- Dates and times are no longer formatted with a hardcoded `de-DE` locale in
  `FindingsPanel`, `ReportDiffPanel`, `Dashboard`, `Monitoring` (chart axis and
  snapshot table) and the former `mockData` helpers — they follow the selected
  UI language, which previously stayed German whatever the language setting
  said (#117).
- `ReportDiffPanel` and `AnnotationPanel` render their user-facing text through
  i18n instead of German literals; `ReportDiffPanel` held a `useTranslation`
  handle it never used (#117).
- `src/i18n/__tests__/fallbacks.test.ts`: resolves every `t("key", "German
  fallback")` call site against the resources, so a key that exists nowhere
  fails a test instead of silently rendering German to English users (#117).
- `ComparisonPanel` and the recording banner in `FindingsPanel` now resolve
  their translations instead of falling through to the inline German defaults:
  the panel read `comparison.*` from the default `common` namespace, where
  those keys never existed (the `comparison` section lives in `viewer` and
  means something else), so its heading, buttons, evidence chips and trend and
  status badges rendered German — or a raw `progressed`/`worsened` identifier —
  in every language (#117).
- The Training data export page renders through i18n instead of German
  literals — it had no `useTranslation` at all: page and card headings, every
  form label, the export and manifest toasts, the manifest preview with its
  error list, and the empty state. Its keys live in a new `training` namespace
  (#117). The split slider's bound labels are interpolated from the same
  constants the slider's `min`/`max` are given, rather than spelling the
  percentages out a second time in each locale file.
- The Monitoring page renders through i18n instead of German literals — page
  title, actions, drift-warning headings, both metric cards with their row
  labels and column headers, the history charts and tooltips, the empty state
  and the snapshot table (#117). Drift alerts now show a readable metric name
  rather than the backend's raw `inference.confidence_avg` identifier.
- `react-resizable-panels` 2.1.9 → 4.12.2 and the `src/components/ui/resizable.tsx`
  wrapper adapted to it: `PanelGroup` → `Group`, `PanelResizeHandle` →
  `Separator`, the group's `direction` prop → `orientation`, and the
  orientation-dependent handle styles moved from the removed
  `data-panel-group-direction` attribute to `aria-orientation`. Panel sizes in
  `DicomViewer` are now percentage strings — v4 reads bare numbers as pixels.
  The Dependabot ignore entry for the package is gone (#198).
- Drained the Dependabot backlog a second time, as one branch rather than
  sixteen PRs each invalidating the next one's lockfile: i18next, react and
  react-dom, react-hook-form, lint-staged, fastapi, uvicorn, alembic, redis, and
  the SimpleITK and TotalSegmentator floors. globals 15 → 17 and
  eslint-plugin-react-refresh 0.4 → 0.5 are majors, but `eslint.config.js` uses
  only `globals.browser` and the `only-export-components` rule, and both survive.
- `react-router-dom` 6.30.1 → 7.18.2 with no source change. The app uses
  BrowserRouter, Routes, Route, Link, NavLink, useLocation and useNavigate, all
  re-exported unchanged; the v7 breaking changes are the former future flags
  becoming defaults, and `src/App.tsx` has no data router, loaders, actions,
  fetchers or relative splat paths for any of them to act on.
- Both `ruff` pins moved to 0.16.1 in one commit. Dependabot proposes
  `backend/requirements-dev.txt` and `.pre-commit-config.yaml` as separate PRs
  from separate ecosystems, and `scripts/check-ruff-pin-sync.sh` fails while they
  disagree — so each half sat red on the other's absence until they landed
  together. Also `pre-commit-hooks` v5 → v6, whose removed hooks this repo does
  not run.
- Drained the Dependabot backlog: the Radix UI set, lucide-react,
  @hookform/resolvers, esbuild, the Cornerstone 4.x set, FastAPI, uvicorn,
  ruff, mypy, fakeredis, mkdocs-material, the segmenter version floors, and
  actions/setup-python + setup-node to v7.
- Raised the npm `open-pull-requests-limit` back to 10 now that the backlog is
  drained.
- Renamed the package from the `vite_react_shadcn_ts` scaffold name to
  `radiolyze` and set an initial `0.1.0` version (was `0.0.0`).

### Removed

- The "Delete" button in batch processing, which confirmed and deleted nothing.
- `ANNOTATION_SEVERITIES` and `ANNOTATION_LATERALITIES` from
  `src/types/annotations.ts` (#117). The first was imported into
  `AnnotationPanel` and never used, the second read by nothing at all.
  Translating them would have left two unused vocabularies in the resources;
  the `AnnotationSeverity`/`AnnotationLaterality` types stay, and whatever
  panel renders them later brings its own list and keys.

- `tailwind.config.ts` and the `autoprefixer` dependency (#197). The theme now
  lives in `src/index.css`; Tailwind 4 does its own vendor prefixing through
  Lightning CSS, which also raises the browser floor to the baseline v4
  targets (Safari 16.4, Chrome 111, Firefox 128).
- `lovable-tagger` and its `componentTagger()` plugin in `vite.config.ts`
  (#124, #194). The Lovable editor is no longer in use, so the dev-build JSX
  source tagging it provided has no consumer. Its peer range
  (`vite@>=5.0.0 <8.0.0`) was also what made the Vite 8 upgrade unresolvable,
  so removing it clears that blocker — the `vite >=8` Dependabot ignore stays
  for now, because the 5 → 8 jump is a coordinated migration in its own right
  (Vitest shares Vite's version line, plus the Node baseline and rollup
  chunking defaults) rather than a bump that was merely being held back.
- The scaffold's Lovable social-preview tags in `index.html`: `og:image` and
  `twitter:image` both pointed at `lovable.dev`, so every link preview of this
  app was branded with a third party and hotlinked an asset from their domain,
  and `twitter:site` credited `@Lovable`. `twitter:card` drops to `summary`,
  there being no image to render large. The Radiolyze-specific `og:title`,
  `og:description` and `og:type` are unchanged.
- `src/components/ui/calendar.tsx`, the `react-day-picker` dependency and the
  `overrides.react-day-picker.react` entry that forced v8 to accept React 19.
  The component was the package's only importer and nothing imported the
  component, so the react-day-picker 8 → 10 bump was failing typecheck on
  shadcn boilerplate that never rendered.
- `@tailwindcss/typography`. It was never added to `plugins` in
  `tailwind.config.ts` and no `prose` class exists in `src/`, so it produced no
  styles.

### Fixed

- `anonymize=True` on `POST /api/v1/training/export` now removes the DICOM
  identifiers on all three formats (#329). It did less than its name says on
  each of them, in a different place: COCO's branch stripped
  `created_by`/`verified_by` from an `attributes` map its own builder never
  writes, so a COCO export was not anonymized at all; HuggingFace and Radiolyze
  pseudonymized the fields `anonymize_annotation` knew by name, but the sample
  key (`id` / `image_id`) is the raw `study_series_instance_frame` string and
  carried the identifiers out beside the pseudonyms that hid them; and under
  `metadata`, where Radiolyze keeps its identifiers, only `study_id` was
  reached — via the `StudyID` DICOM tag — leaving series and instance raw.
  The identifiers now become pseudonyms in one place, `frame_ids()` in
  `app/services/training_export/images.py`, and every key, path and URL
  downstream is built from what it returns, so a key cannot disagree with the
  fields beside it. `app/anonymize.py` pseudonymizes values only; it no longer
  reassembles paths it cannot see the shape of.
  A new test exports each format with `anonymize=True` and asserts that no raw
  study, series or instance identifier appears anywhere in the archive — the
  assurance that was missing, and the one scan that finds all three defects.
- An anonymized Radiolyze export resolves its own images again (#329). Because
  `anonymize_annotation` rebuilt `image_path` and `wado_url` from top-level
  identifiers that this format keeps under `metadata`, it built them from empty
  strings — `images/___0.png`,
  `/wado-rs/studies//series//instances//frames/1/rendered` — and stamped every
  sample with frame 1, so no sample pointed at its image and the dataset was
  not trainable. Frame numbers are 1-based in one place now
  (`images._frame_path`), and with `includeImages` the archive stores each
  frame under the pseudonymized member name the dataset points at, while still
  fetching it from the PACS under its real identifiers.
- Approving a report now changes something on screen (#297). The
  `report_status` WebSocket payload carried `asrStatus`, `aiStatus` and
  `qaStatus` but never the status of the report itself, and
  `useReportStatusSync.getEnhancedItems()` overlaid only the first two — so the
  queue badge kept showing the state from the last DICOMweb fetch, and
  `ImpressionPanel`, which never received the report status at all, left
  "Approve & Finalize" enabled on an already finalized report for the backend
  to reject with a 409. `POST /reports/{id}/finalize`, `PATCH /reports/{id}`
  and the inference worker's transition to `draft` now all publish `status`;
  the queue merges it like the other two, and the panel disables approval on a
  finalized report and names the approver and the approval time instead. The
  queue badge also falls back to the pending style for a status outside its
  table rather than throwing, now that the value can arrive over the socket.
- Concurrent writes no longer collide on the audit chain. `add_audit_event()`
  derived `seq`/`prev_hash` from the tail of `audit_events` and inserted
  without holding anything, so overlapping requests read the same tail and all
  but one died on `ix_audit_events_seq` — taking the surrounding transaction
  with them, which turned parallel `POST /api/v1/reports/create` calls into
  500s and lost the reports, not just the audit rows. The append now takes a
  transaction-level advisory lock (Postgres) before reading the tail, so
  writers queue and the chain stays gap-free. Reproduced against Postgres with
  12 concurrent writers: 48 of 60 appends failed before, none after.
- Mesh decimation in the segmenter never ran. `Trimesh.simplify_quadric_decimation`
  is a wrapper around the optional `fast-simplification` package, which
  `services/segmenter/requirements.txt` did not declare, and it was additionally
  called with the face count in the first positional parameter — which is
  `percent`, a 0.0–1.0 ratio. Either fault alone raises, and `_decimate` catches
  every exception and returns the input mesh, so `MESH_MAX_FACES` was inert and
  the viewer was served un-decimated meshes. Both predate trimesh 5; 4.12.2 fails
  identically. `test_meshing.py` now asserts the target face count is reached, that
  Taubin smoothing moves vertices, and that `MESH_MAX_FACES` reaches the artifact —
  the previous `face_count > 0` assertion was satisfied by the fallback.
- `GET /api/v1/inference/status/{job_id}` returned 500 for every job still
  queued or started. The stuck-job check read `.tzinfo` off `queued_at`, which
  was a `str`, so it raised `AttributeError` before it could compare anything.
  Fixed by the timestamp migration above, and pinned by a test (#102).

### Security

- `docker-compose.yml` no longer defaults any credential: `POSTGRES_PASSWORD`,
  `ORTHANC_PASSWORD`, `SEGMENTER_API_KEY` and the newly forwarded
  `JWT_SECRET_KEY` are required variables (`${VAR:?…}`), so compose refuses to
  start and names the missing variable instead of silently bringing the stack
  up on the well-known `app`/`orthanc` dev credentials (#99).
- `JWT_SECRET_KEY`, `ENVIRONMENT` and `CORS_ORIGINS` now actually reach the
  backend container. Setting them in `.env` previously had no effect — compose
  read `.env` for interpolation only and never passed them through, so a
  deployment that followed `env.example` still signed auth cookies with the
  development secret (#99).
- `orthanc/entrypoint.sh` and `docker/docker-entrypoint.d/dicom-web-auth.sh`
  (the production nginx image) fail loudly on a missing password instead of
  falling back to `orthanc`/`orthanc`, so the guarantee also holds for images
  started outside compose.
