# Frontend Architecture

## Structure

The UI is divided into three main areas:

- **Left Sidebar**: Patient info, prior studies, series, queue, WebSocket status
- **Viewer**: DICOM display, tools, series navigation, comparison mode
- **Right Panel**: Findings, impression, critical findings, addenda, QA, templates, guidelines

## UI Components (excerpt)

- `MainLayout`: Layout shell (header + 3 columns)
- `DicomViewer`: Cornerstone stack viewer (tools, W/L presets, prefetch, viewport sync)
- `ComparisonViewer`: Split view for comparing prior studies
- `ProgressOverlay`: ASR/AI/QA status display
- `FindingsPanel`: ASR-driven dictation UI
- `ImpressionPanel`: AI suggestion + sign-off + SR export
- `CriticalFindingBanner`: Critical findings that have to be acknowledged
- `AddendumPanel`: Supplements to a signed report
- `TemplatesPanel`: Built-in report templates
- `GuidelinesPanel`: Search in the guidelines

## State Management

- UI state is local to components
- Central report state via `useReport` hook, a composition of `useReportStore`, `useReportMutations`, `useInference` and `useQaChecks` (`src/hooks/reporting/`). What the workspace does with it is in `src/hooks/workspace/`
- Saved reports and unsaved text via `useReportStore`, both keyed by report id. Whatever finishes later (AI job, dictation, save) writes to the report it was started for, never to "the open one"
- ASR state via `useASR` hook (audio upload; mock only with `VITE_ALLOW_MOCK_FALLBACK=true`)
- Keyboard shortcuts via `useKeyboardShortcuts`
- WebSocket live updates via `useWebSocket` + `useReportStatusSync`
- Viewport synchronization via `onViewportChange` / `syncState` props
- Viewer lifecycle via Cornerstone hooks (stack setup, prefetch, sync, reset)
- Queue via `useDicomWebQueue` (DICOMweb + report get/create), newest studies first, 25 at a time
- Server data goes through `@tanstack/react-query`
- Prior studies via `usePriorStudies` (DICOMweb PatientID filter)
- Notifications via `useNotifications` (audit log + WS refresh)

## Hooks

| Hook                   | Purpose                                          |
| ---------------------- | ------------------------------------------------ |
| `useWebSocket`         | WebSocket connection with auto-reconnect         |
| `useReportStatusSync`  | Merge live status updates into UI state          |
| `useReport`            | Report CRUD + status                             |
| `useReportStore`       | Saved reports and drafts by report id            |
| `useCriticalFindings`  | Critical findings of the open report             |
| `useWorkspaceInference`| AI jobs and what happens to their suggestions    |
| `useSegmentation`      | Start and follow a segmentation                  |
| `useASR`               | Audio recording + transcription                  |
| `useKeyboardShortcuts` | Global shortcuts (viewer, navigation)            |
| `useUserPreferences`   | Persisted user settings                          |
| `useDicomWebQueue`     | DICOMweb studies + report sync                   |
| `usePriorStudies`      | Prior studies via DICOMweb                       |
| `useStudyLookup`       | Study metadata for UI enrichment                 |
| `useNotifications`     | Audit log notifications                          |

## Viewer Hooks (Cornerstone)

- `useDicomSeriesInstances`: DICOMweb instances -> ImageIds/ImageRefs
- `useCornerstoneStackViewport`: RenderingEngine + viewport setup
- `useCornerstoneStackSetup`: Set stack + apply VOI presets
- `useCornerstoneViewerTools`: Tool selection (zoom/pan/WL/measurement)
- `useStackFrameNavigation`: Frame navigation + requested frame
- `useStackPrefetch`: Prefetch around the current frame
- `useApplyViewportSyncState`: Apply external sync states
- `useViewportSync`: Debounced sync in comparison mode
- `useLinkedFrames`: Scrolls both stacks of a comparison together
- `useImagePlacement`: Where the image is on screen, for the AI boxes
- `useAnnotationMode`: Annotations for training data
- `useViewerReset`: Reset tool, W/L, zoom, and frame

Viewer configuration:

- `src/config/viewer.ts` (tools + window/level presets)

## Pages

| Route      | Component | Description                          |
| ---------- | --------- | ------------------------------------ |
| `/`        | Index     | Main workspace (viewer + panels)     |
| `/batch`   | Batch     | Batch dashboard with bulk actions    |
| `/history` | History   | Audit log and report history         |
| `/settings`| Settings  | User preferences, prompts            |
| `/training`| Training  | Training data export (admins)        |
| `/dashboard`| Dashboard | State of the services, counters     |
| `/monitoring`| Monitoring | Drift of AI and QA results        |
| `/login`   | Login     | Login                                |

## Accessibility

- Focus indicators (Tailwind tokens)
- Button labels + ARIA on critical controls
- Reduced motion via CSS

## Known Technical Debt

- Every study in the worklist has the priority "normal"; there is no queue endpoint
- No user interface yet for accounts, QA rules, guidelines, PDF export, peer review, report templates of the API, volume analysis and AI comparison with a prior study (`ComparisonPanel`, `PeerReviewDialog`, `StructuredReportForm` and `useVolumeInference` exist but are not used)
- Notification read state is local only (no server-side status)
