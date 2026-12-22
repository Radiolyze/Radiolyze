import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { toast } from "sonner";
import type { ImageRef, QueueItem, Report, ReportStatus, Series } from "@/types/radiology";
import { useDicomWebQueue } from "@/hooks/useDicomWebQueue";
import { usePriorStudies } from "@/hooks/usePriorStudies";
import { reportClient, type ReportResponsePayload } from "@/services/reportClient";
import { ReportWorkspace } from "../ReportWorkspace";
// The layout header translates its labels; without this the shared instance is
// never initialised and react-i18next warns on every render.
import "@/i18n";

// The real panels drag cornerstone and vtk in with them, neither of which runs
// under jsdom. What this test is for is the wiring — which hook feeds which
// prop — so each panel is replaced by a probe that renders what it was handed.
vi.mock("@/components/Sidebar/LeftSidebar", () => ({
  LeftSidebar: ({
    patient,
    study,
    queueItems,
    selectedSeriesId,
    onSelectQueueItem,
    wsConnected,
  }: {
    patient: { name: string };
    study: { studyDescription: string };
    queueItems: QueueItem[];
    selectedSeriesId: string | null;
    onSelectQueueItem: (item: QueueItem) => void;
    wsConnected?: boolean;
  }) => (
    <div>
      <span data-testid="patient">{patient.name}</span>
      <span data-testid="study">{study.studyDescription}</span>
      <span data-testid="series">{selectedSeriesId ?? "none"}</span>
      <span data-testid="ws">{wsConnected ? "connected" : "offline"}</span>
      {queueItems.map((item) => (
        <button key={item.id} onClick={() => onSelectQueueItem(item)}>
          {item.id}
        </button>
      ))}
    </div>
  ),
}));

vi.mock("@/components/Viewer/ComparisonViewer", () => ({
  ComparisonViewer: ({
    currentSeries,
    priorStudies = [],
    onImageRefsChange,
  }: {
    currentSeries: Series | null;
    priorStudies?: Array<{ label: string }>;
    onImageRefsChange?: (refs: ImageRef[]) => void;
  }) => (
    <div>
      <span data-testid="viewer-series">{currentSeries?.id ?? "none"}</span>
      <span data-testid="viewer-priors">{priorStudies.map((p) => p.label).join(",")}</span>
      <button onClick={() => onImageRefsChange?.([])}>emit-refs</button>
    </div>
  ),
}));

vi.mock("@/components/RightPanel/RightPanel", () => ({
  RightPanel: ({
    report,
    findings,
    impression,
    unsaved = {},
    onFindingsChange,
    onImpressionChange,
    onSave,
    onDictated,
  }: {
    report: Report;
    findings: string;
    impression: string;
    unsaved?: Record<string, string>;
    onFindingsChange: (text: string) => void;
    onImpressionChange: (text: string) => void;
    onSave?: () => Promise<boolean>;
    onDictated?: (reportId: string, text: string) => void;
  }) => (
    <div>
      <span data-testid="report">{report.id}</span>
      <span data-testid="status">{report.status}</span>
      <span data-testid="signer">{report.approvedBy}</span>
      <span data-testid="unsaved">{Object.keys(unsaved).join(",")}</span>
      <textarea
        aria-label="findings"
        value={findings}
        onChange={(event) => onFindingsChange(event.target.value)}
      />
      <textarea
        aria-label="impression"
        value={impression}
        onChange={(event) => onImpressionChange(event.target.value)}
      />
      <button onClick={() => void onSave?.()}>save</button>
      <button onClick={() => onDictated?.("report-a", "Diktat")}>dictated for a</button>
    </div>
  ),
}));

vi.mock("@/hooks/useDicomWebQueue", () => ({ useDicomWebQueue: vi.fn() }));
vi.mock("@/hooks/usePriorStudies", () => ({ usePriorStudies: vi.fn() }));
const liveStatus = vi.hoisted(() => ({ current: {} as Record<string, { status: ReportStatus }> }));
vi.mock("@/hooks/useReportStatusSync", () => ({
  useReportStatusSync: () => ({
    isConnected: true,
    getEnhancedItems: (items: QueueItem[]) => items,
    getReportStatus: (id: string) => liveStatus.current[id],
  }),
}));
vi.mock("@/hooks/useUserPreferences", () => ({
  useUserPreferences: () => ({ preferences: { asrLanguage: "de-DE" } }),
}));
vi.mock("@/hooks/useKeyboardShortcuts", () => ({ useKeyboardShortcuts: vi.fn() }));
vi.mock("@/hooks/useDateFormat", () => ({
  useDateFormat: () => ({ formatDate: (value: string) => `fmt:${value}` }),
}));
vi.mock("@/services/auditLogger", () => ({ auditLogger: { logEvent: vi.fn() } }));
vi.mock("@/services/reportClient", () => ({
  reportClient: {
    getReport: vi.fn(),
    updateReport: vi.fn(),
    createComparison: vi.fn(),
    recordView: vi.fn().mockResolvedValue(undefined),
    checkCriticalFindings: vi.fn().mockResolvedValue([]),
  },
}));
vi.mock("@/services/qaClient", () => ({
  qaClient: { runChecks: vi.fn().mockResolvedValue({ passes: true, warnings: [], failures: [] }) },
}));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock("@/lib/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

const dicomWebQueue = vi.mocked(useDicomWebQueue);
const priorStudies = vi.mocked(usePriorStudies);
const getReport = vi.mocked(reportClient.getReport);
const updateReport = vi.mocked(reportClient.updateReport);

const series = (id: string): Series => ({
  id,
  studyId: "study-1",
  seriesNumber: 1,
  seriesDescription: id,
  modality: "CT",
  frameCount: 10,
});

const queueItem = (id: string, patientName: string, findingsText = ""): QueueItem => ({
  id,
  patient: {
    id: `pat-${id}`,
    name: patientName,
    dateOfBirth: "1980-01-01",
    gender: "F",
    mrn: `MRN-${id}`,
  },
  study: {
    id: `study-${id}`,
    patientId: `pat-${id}`,
    accessionNumber: `ACC-${id}`,
    modality: "CT",
    studyDate: "2026-03-14",
    studyDescription: `Thorax ${id}`,
    referringPhysician: "Dr. Who",
    series: [series(`series-${id}`)],
  },
  report: {
    id: `report-${id}`,
    studyId: `study-${id}`,
    patientId: `pat-${id}`,
    status: "pending",
    findingsText,
    impressionText: "",
    createdAt: "2026-03-14T00:00:00Z",
    updatedAt: "2026-03-14T00:00:00Z",
    qaStatus: "pending",
    qaWarnings: [],
  },
  priority: "normal",
});

const mockQueue = (items: QueueItem[], isLoading = false) => {
  dicomWebQueue.mockReturnValue({
    items,
    isLoading,
    error: null,
  } as ReturnType<typeof useDicomWebQueue>);
};

beforeEach(() => {
  vi.clearAllMocks();
  mockQueue([]);
  liveStatus.current = {};
  getReport.mockRejectedValue(new Error("offline"));
  priorStudies.mockReturnValue({
    priorStudies: [],
    isLoading: false,
    error: null,
  } as ReturnType<typeof usePriorStudies>);
});

afterEach(cleanup);

// MainLayout renders the app header, which reads the current route.
let queryClient: QueryClient;
beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
const workspace = (path = "/") => (
  <QueryClientProvider client={queryClient}>
    <MemoryRouter initialEntries={[path]}>
      <ReportWorkspace />
    </MemoryRouter>
  </QueryClientProvider>
);

const renderWorkspace = () => render(workspace());

describe("ReportWorkspace — before a report is open", () => {
  it("shows the loading placeholder while the worklist is still coming", () => {
    mockQueue([], true);
    renderWorkspace();

    expect(screen.getByTestId("study")).toHaveTextContent("Lade Studien...");
    expect(screen.getByTestId("report")).toHaveTextContent("placeholder");
  });

  it("says so when the worklist came back empty", () => {
    mockQueue([]);
    renderWorkspace();

    expect(screen.getByTestId("study")).toHaveTextContent("Keine Studien");
  });
});

describe("ReportWorkspace — with a worklist", () => {
  it("opens the report the address asks for", async () => {
    mockQueue([queueItem("a", "Doe^Jane"), queueItem("b", "Roe^Jim")]);
    render(workspace("/?report=report-b"));

    await waitFor(() => expect(screen.getByTestId("report")).toHaveTextContent("report-b"));
    expect(screen.getByTestId("patient")).toHaveTextContent("Roe^Jim");
  });

  it("says so when it opens another report than the one asked for", async () => {
    mockQueue([queueItem("a", "Doe^Jane")]);
    render(workspace("/?report=report-x"));

    await waitFor(() => expect(screen.getByTestId("report")).toHaveTextContent("report-a"));
    expect(toast.error).toHaveBeenCalledTimes(1);
  });

  it("opens the first item, its series and its report", async () => {
    mockQueue([queueItem("a", "Doe^Jane", "Erster Befund"), queueItem("b", "Roe^Jim")]);
    renderWorkspace();

    await waitFor(() => expect(screen.getByTestId("report")).toHaveTextContent("report-a"));
    expect(screen.getByTestId("patient")).toHaveTextContent("Doe^Jane");
    expect(screen.getByTestId("series")).toHaveTextContent("series-a");
    expect(screen.getByTestId("viewer-series")).toHaveTextContent("series-a");
    expect(screen.getByLabelText("findings")).toHaveValue("Erster Befund");
  });

  it("switches patient, series, report and draft together when another item is picked", async () => {
    mockQueue([queueItem("a", "Doe^Jane", "Erster Befund"), queueItem("b", "Roe^Jim", "Zweiter")]);
    renderWorkspace();

    await waitFor(() => expect(screen.getByTestId("report")).toHaveTextContent("report-a"));
    fireEvent.click(screen.getByRole("button", { name: "b" }));

    await waitFor(() => expect(screen.getByTestId("report")).toHaveTextContent("report-b"));
    expect(screen.getByTestId("patient")).toHaveTextContent("Roe^Jim");
    expect(screen.getByTestId("series")).toHaveTextContent("series-b");
    expect(screen.getByLabelText("findings")).toHaveValue("Zweiter");
  });

  it("keeps what the radiologist types in the findings box", async () => {
    mockQueue([queueItem("a", "Doe^Jane", "Erster Befund")]);
    renderWorkspace();

    await waitFor(() => expect(screen.getByTestId("report")).toHaveTextContent("report-a"));
    fireEvent.change(screen.getByLabelText("findings"), { target: { value: "Ergänzt" } });

    expect(screen.getByLabelText("findings")).toHaveValue("Ergänzt");
  });

  it("keeps the unsaved draft when a status event rebuilds the worklist", async () => {
    mockQueue([queueItem("a", "Doe^Jane", "Erster Befund")]);
    const { rerender } = renderWorkspace();

    await waitFor(() => expect(screen.getByTestId("report")).toHaveTextContent("report-a"));
    fireEvent.change(screen.getByLabelText("findings"), { target: { value: "Ergänzt" } });

    // Same report, new objects: what every WebSocket event for any report does.
    mockQueue([queueItem("a", "Doe^Jane", "Erster Befund"), queueItem("b", "Roe^Jim")]);
    rerender(workspace());

    await waitFor(() => expect(screen.getByRole("button", { name: "b" })).toBeInTheDocument());
    expect(screen.getByLabelText("findings")).toHaveValue("Ergänzt");
  });

  it("passes the live WebSocket state through to the sidebar", async () => {
    mockQueue([queueItem("a", "Doe^Jane")]);
    renderWorkspace();

    await waitFor(() => expect(screen.getByTestId("ws")).toHaveTextContent("connected"));
  });

  it("hands the viewer the patient's priors, labelled and date-formatted", async () => {
    mockQueue([queueItem("a", "Doe^Jane")]);
    priorStudies.mockReturnValue({
      priorStudies: [
        {
          id: "study-old",
          patientId: "pat-a",
          accessionNumber: "ACC-old",
          modality: "CT",
          studyDate: "2026-01-14",
          studyDescription: "Thorax Vorbefund",
          referringPhysician: "Dr. Who",
          series: [series("series-old")],
        },
      ],
      isLoading: false,
      error: null,
    } as ReturnType<typeof usePriorStudies>);

    renderWorkspace();

    await waitFor(() =>
      expect(screen.getByTestId("viewer-priors")).toHaveTextContent("Thorax Vorbefund"),
    );
  });
});

describe("ReportWorkspace — what belongs to which report", () => {
  const answer = (
    id: string,
    overrides: Partial<ReportResponsePayload>,
  ): ReportResponsePayload => ({
    id: `report-${id}`,
    study_id: `study-${id}`,
    patient_id: `pat-${id}`,
    status: "draft",
    findings_text: "",
    impression_text: "",
    created_at: "2026-03-14T00:00:00Z",
    updated_at: "2026-03-14T00:05:00Z",
    qa_status: "pending",
    qa_warnings: [],
    ...overrides,
  });

  const openBoth = async () => {
    mockQueue([queueItem("a", "Doe^Jane", "Alt"), queueItem("b", "Roe^Jim", "Befund B")]);
    const view = renderWorkspace();
    await waitFor(() => expect(screen.getByTestId("report")).toHaveTextContent("report-a"));
    return view;
  };
  const type = (field: string, value: string) =>
    fireEvent.change(screen.getByLabelText(field), { target: { value } });
  const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

  it("saves the impression along with the findings instead of discarding it", async () => {
    await openBoth();
    updateReport.mockResolvedValue(answer("a", { findings_text: "Neu", impression_text: "Fazit" }));
    type("findings", "Neu");
    type("impression", "Fazit");

    click("save");

    await waitFor(() => expect(screen.getByTestId("unsaved")).toBeEmptyDOMElement());
    expect(updateReport.mock.calls[0].slice(0, 2)).toEqual([
      "report-a",
      { findingsText: "Neu", impressionText: "Fazit" },
    ]);
    expect(screen.getByLabelText("impression")).toHaveValue("Fazit");
  });

  it("shows the saved text after going to another patient and back", async () => {
    await openBoth();
    updateReport.mockResolvedValue(answer("a", { findings_text: "Neu" }));
    type("findings", "Neu");
    click("save");
    await waitFor(() => expect(screen.getByTestId("unsaved")).toBeEmptyDOMElement());

    // The worklist still holds the copy from before the save.
    click("b");
    click("a");

    expect(screen.getByLabelText("findings")).toHaveValue("Neu");
  });

  it("brings unsaved text back with its own patient", async () => {
    await openBoth();
    type("findings", "Noch nicht gespeichert");

    click("b");
    expect(screen.getByLabelText("findings")).toHaveValue("Befund B");
    expect(screen.getByTestId("unsaved")).toBeEmptyDOMElement();

    click("a");
    expect(screen.getByLabelText("findings")).toHaveValue("Noch nicht gespeichert");
  });

  it("puts a dictation into the report it was recorded for", async () => {
    await openBoth();
    click("b");
    click("dictated for a");

    expect(screen.getByLabelText("findings")).toHaveValue("Befund B");
    click("a");
    expect(screen.getByLabelText("findings")).toHaveValue("Alt\n\nDiktat");
  });

  it("loads the current copy when a report is opened", async () => {
    getReport.mockImplementation(async (id) =>
      answer(id.replace("report-", ""), { findings_text: "Von anderswo geändert" }),
    );
    await openBoth();

    await waitFor(() =>
      expect(screen.getByLabelText("findings")).toHaveValue("Von anderswo geändert"),
    );
  });

  it("loads text and signer when someone else signs the open report", async () => {
    const { rerender } = await openBoth();
    getReport.mockResolvedValue(
      answer("a", {
        status: "finalized",
        findings_text: "Unterschrieben",
        approved_by: "dr.meier",
        approved_at: "2026-03-14T00:05:00Z",
      }),
    );

    liveStatus.current = { "report-a": { status: "finalized" } };
    rerender(workspace());

    await waitFor(() => expect(screen.getByTestId("signer")).toHaveTextContent("dr.meier"));
    expect(screen.getByLabelText("findings")).toHaveValue("Unterschrieben");
  });
});
