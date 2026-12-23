# Frontend Architektur

## Struktur

Die UI ist in drei Hauptbereiche gegliedert:

- **Left Sidebar**: Patient, Voruntersuchungen, Serien, Queue, WebSocket-Status
- **Viewer**: DICOM Anzeige, Tools, Seriennavigation, Vergleichsmodus
- **Right Panel**: Findings, Impression, kritische Befunde, Nachtraege, QA, Templates, Guidelines

## UI Komponenten (Auszug)

- `MainLayout`: Layout-Rahmen (Header + 3 Spalten)
- `DicomViewer`: Cornerstone Stack-Viewer (Tools, W/L Presets, Prefetch, Viewport Sync)
- `ComparisonViewer`: Split-View für Prior Studies Vergleich
- `ProgressOverlay`: ASR/AI/QA Status
- `FindingsPanel`: ASR gesteuertes Dictation UI
- `ImpressionPanel`: KI-Vorschlag + Freigabe + SR Export
- `CriticalFindingBanner`: Kritische Befunde, die bestaetigt werden muessen
- `AddendumPanel`: Nachtraege zu einem unterschriebenen Bericht
- `TemplatesPanel`: Eingebaute Befundvorlagen
- `GuidelinesPanel`: Suche in den Leitlinien

## State-Management

- UI State lokal in Komponenten
- Zentraler Report-Status via `useReport` Hook, zusammengesetzt aus `useReportStore`, `useReportMutations`, `useInference` und `useQaChecks` (`src/hooks/reporting/`). Was der Arbeitsplatz damit macht, steht in `src/hooks/workspace/`
- Gespeicherte Reports und ungespeicherter Text via `useReportStore`, beide je Report-ID. Was spaeter fertig wird (KI-Job, Diktat, Speichern), schreibt in den Report, fuer den es gestartet wurde, nie in "den offenen"
- ASR Status via `useASR` Hook (Audio Upload; Mock nur mit `VITE_ALLOW_MOCK_FALLBACK=true`)
- Tastatur-Shortcuts via `useKeyboardShortcuts`
- WebSocket Live-Updates via `useWebSocket` + `useReportStatusSync`
- Viewport-Synchronisierung via `onViewportChange` / `syncState` Props
- Viewer Lifecycle via Cornerstone Hooks (Stack Setup, Prefetch, Sync, Reset)
- Queue via `useDicomWebQueue` (DICOMweb + Report get/create), neueste Studien zuerst, je 25
- Serverdaten laufen ueber `@tanstack/react-query`
- Prior Studies via `usePriorStudies` (DICOMweb PatientID Filter)
- Notifications via `useNotifications` (Audit Log + WS Refresh)

## Hooks

| Hook                   | Zweck                                      |
| ---------------------- | ------------------------------------------ |
| `useWebSocket`         | WebSocket-Verbindung mit Auto-Reconnect    |
| `useReportStatusSync`  | Live-Status-Updates in UI-State mergen     |
| `useReport`            | Report CRUD + Status                       |
| `useReportStore`       | Gespeicherte Reports und Entwuerfe je ID   |
| `useCriticalFindings`  | Kritische Befunde des offenen Berichts     |
| `useWorkspaceInference`| KI-Jobs und was mit ihren Vorschlaegen geschieht |
| `useSegmentation`      | Segmentierung starten und verfolgen        |
| `useASR`               | Audio-Aufnahme + Transkription             |
| `useKeyboardShortcuts` | Globale Shortcuts (Viewer, Navigation)     |
| `useUserPreferences`   | Persistierte User-Einstellungen            |
| `useDicomWebQueue`     | DICOMweb Studien + Report Sync             |
| `usePriorStudies`      | Voruntersuchungen via DICOMweb             |
| `useStudyLookup`       | Studien-Metadaten fuer UI-Enrichment       |
| `useNotifications`     | Audit Log Benachrichtigungen               |

## Viewer Hooks (Cornerstone)

- `useDicomSeriesInstances`: DICOMweb Instances -> ImageIds/ImageRefs
- `useCornerstoneStackViewport`: RenderingEngine + Viewport Setup
- `useCornerstoneStackSetup`: Stack setzen + VOI Presets anwenden
- `useCornerstoneViewerTools`: Tool-Selection (Zoom/Pan/WL/Messen)
- `useStackFrameNavigation`: Frame Navigation + Requested Frame
- `useStackPrefetch`: Prefetch um aktuellen Frame
- `useApplyViewportSyncState`: Externe Sync-States anwenden
- `useViewportSync`: Debounced Sync bei Vergleichsmodus
- `useLinkedFrames`: Scrollt beide Stacks eines Vergleichs zusammen
- `useImagePlacement`: Wo das Bild auf dem Bildschirm liegt, fuer die KI-Boxen
- `useAnnotationMode`: Annotationen fuer Trainingsdaten
- `useViewerReset`: Reset von Tool, W/L, Zoom, Frame

Viewer Konfiguration:

- `src/config/viewer.ts` (Tools + Window/Level Presets)

## Pages

| Route      | Komponente | Beschreibung                        |
| ---------- | ---------- | ----------------------------------- |
| `/`        | Index      | Haupt-Workspace (Viewer + Panels)   |
| `/batch`   | Batch      | Batch-Dashboard mit Bulk-Actions    |
| `/history` | History    | Audit-Log und Report-Historie       |
| `/settings`| Settings   | Benutzereinstellungen, Prompts      |
| `/training`| Training   | Trainingsdaten-Export (Admins)      |
| `/dashboard`| Dashboard | Zustand der Dienste, Zaehler        |
| `/monitoring`| Monitoring | Drift von KI- und QA-Ergebnissen  |
| `/login`   | Login      | Anmeldung                           |

## Accessibility

- Fokusindikatoren (Tailwind tokens)
- Button Labels + ARIA in kritischen Controls
- Reduced Motion via CSS

## Technische Schulden (bekannt)

- Jede Studie der Arbeitsliste hat die Prioritaet "normal"; es gibt keinen Queue Endpoint
- Noch ohne Oberflaeche: Konten, QA-Regeln, Pflege der Leitlinien, PDF-Export, Peer Review, Report-Templates der API, Volumenanalyse und KI-Vergleich mit einer Voruntersuchung (`ComparisonPanel`, `PeerReviewDialog`, `StructuredReportForm` und `useVolumeInference` gibt es, sie werden aber nicht benutzt)
- Notification Read-State nur lokal (kein serverseitiger Status)
