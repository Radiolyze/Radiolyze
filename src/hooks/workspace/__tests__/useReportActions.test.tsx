import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { toast } from "sonner";
import type { Report } from "@/types/radiology";
import { ApiError } from "@/services/apiClient";
import { auditLogger } from "@/services/auditLogger";
import { reportClient } from "@/services/reportClient";
import { useReportActions } from "../useReportActions";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

vi.mock("@/services/auditLogger", () => ({
  auditLogger: { logEvent: vi.fn() },
}));

vi.mock("@/services/reportClient", () => ({
  reportClient: { exportStructuredReport: vi.fn(), recordView: vi.fn() },
}));

vi.mock("@/lib/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

const logEvent = vi.mocked(auditLogger.logEvent);
const exportStructuredReport = vi.mocked(reportClient.exportStructuredReport);

const report = (overrides: Partial<Report> = {}): Report => ({
  id: "report-1",
  studyId: "study-1",
  patientId: "pat-1",
  status: "pending",
  findingsText: "",
  impressionText: "",
  createdAt: "2026-03-14T00:00:00Z",
  updatedAt: "2026-03-14T00:00:00Z",
  qaStatus: "pending",
  qaWarnings: [],
  ...overrides,
});

const recordView = vi.mocked(reportClient.recordView);

const setup = (initial: Report | null, hasConflict = false) => {
  const current = { report: initial ?? undefined };
  const mocks = {
    getReport: vi.fn(() => current.report),
    saveReport: vi.fn().mockResolvedValue({ findings: "Neuer Befund" }),
    approveReport: vi.fn().mockResolvedValue(undefined),
    addAddendum: vi.fn().mockResolvedValue(undefined),
    runQAChecks: vi.fn().mockResolvedValue({ status: "pass", checks: [], warnings: [] }),
    critical: { recheck: vi.fn().mockResolvedValue([]), acknowledge: vi.fn() },
  };
  const view = renderHook(
    (props) => useReportActions({ report: props.value, hasConflict: props.hasConflict, ...mocks }),
    { initialProps: { value: initial, hasConflict } },
  );
  return { ...view, ...mocks, current };
};

const createObjectURL = vi.fn(() => "blob:report");
const revokeObjectURL = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  recordView.mockResolvedValue(undefined);
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = revokeObjectURL;
  exportStructuredReport.mockResolvedValue({
    blob: new Blob(["{}"]),
    fileName: "report-1.json",
  } as never);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("useReportActions — audit", () => {
  it("records that the report was opened", () => {
    setup(report());

    expect(logEvent).toHaveBeenCalledWith({
      eventType: "report_opened",
      reportId: "report-1",
    });
  });

  it("records nothing while no report is open", () => {
    setup(null);
    expect(logEvent).not.toHaveBeenCalled();
  });

  it("records once per report, not on every render", () => {
    const { rerender } = setup(report());
    rerender({ value: report({ qaStatus: "pass" }), hasConflict: false });

    expect(logEvent).toHaveBeenCalledTimes(1);
  });

  it("records again when a different report is opened", () => {
    const { rerender } = setup(report());
    rerender({ value: report({ id: "report-2", studyId: "study-2" }), hasConflict: false });

    expect(logEvent).toHaveBeenCalledTimes(2);
    expect(logEvent).toHaveBeenLastCalledWith({
      eventType: "report_opened",
      reportId: "report-2",
    });
  });
});

describe("useReportActions — what was on screen", () => {
  it("tells the backend which version is shown, and again when that changes", () => {
    const { rerender } = setup(report({ version: "v1" }));
    rerender({ value: report({ version: "v1", qaStatus: "pass" }), hasConflict: false });
    rerender({ value: report({ version: "v2" }), hasConflict: false });

    expect(recordView.mock.calls).toEqual([
      ["report-1", "v1"],
      ["report-1", "v2"],
    ]);
  });

  it("waits while the screen shows the user's own text instead", () => {
    const changed = report({ version: "v2" });
    const { rerender } = setup(changed, true);
    expect(recordView).not.toHaveBeenCalled();

    rerender({ value: changed, hasConflict: false });
    expect(recordView).toHaveBeenCalledWith("report-1", "v2");
  });

  it("has nothing to say about a signed report", () => {
    setup(report({ version: "v1", status: "finalized" }));
    expect(recordView).not.toHaveBeenCalled();
  });
});

describe("useReportActions — approve", () => {
  it("names the signer the backend recorded, not the one sent", async () => {
    const { result, approveReport, current } = setup(report());
    approveReport.mockImplementation(async () => {
      current.report = report({ status: "finalized", approvedBy: "dr.meier" });
    });

    await act(async () => result.current.approve("  Someone else  "));

    expect(approveReport).toHaveBeenCalledWith("report-1", "Someone else");
    expect(toast.success).toHaveBeenCalledWith("Approved by dr.meier");
  });

  it("reports a failed sign-off instead of throwing", async () => {
    const { result, approveReport } = setup(report());
    approveReport.mockRejectedValue(new Error("500"));

    await act(async () => result.current.approve("Dr. Meier"));

    expect(toast.error).toHaveBeenCalledWith("Approval failed");
  });

  it.each([
    ["draft", "The report was changed elsewhere in the meantime. Your text is not saved."],
    ["finalized", "The report is already approved. Supplement it with an addendum."],
  ] as const)("says why it was refused when the report is now %s", async (status, message) => {
    const { result, approveReport, current } = setup(report());
    approveReport.mockImplementation(async () => {
      current.report = report({ status });
      throw new ApiError("Conflict", 409);
    });

    await act(async () => result.current.approve("Dr. Meier"));

    expect(toast.error).toHaveBeenCalledWith(message);
  });
});

describe("useReportActions — save", () => {
  it("saves and then checks the text that was stored", async () => {
    const stored = report({ findingsText: "Neuer Befund", impressionText: "Beurteilung" });
    const { result, saveReport, runQAChecks } = setup(stored);

    await act(async () => expect(await result.current.save()).toBe(true));

    expect(saveReport).toHaveBeenCalledWith("report-1");
    expect(toast.success).toHaveBeenCalledWith("Report saved");
    expect(runQAChecks).toHaveBeenCalledWith({
      reportId: "report-1",
      findingsText: "Neuer Befund",
      impressionText: "Beurteilung",
    });
  });

  it("runs no check when there was nothing to save", async () => {
    const { result, saveReport, runQAChecks } = setup(report());
    saveReport.mockResolvedValue(null);

    await act(async () => expect(await result.current.save()).toBe(true));

    expect(runQAChecks).not.toHaveBeenCalled();
  });

  it.each([
    ["no report is open", null],
    ["the report is signed", report({ status: "finalized" })],
  ])("does nothing when %s", async (_label, value) => {
    const { result, saveReport } = setup(value);

    await act(async () => expect(await result.current.save()).toBe(false));

    expect(saveReport).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("reports a failed save instead of throwing", async () => {
    const { result, saveReport } = setup(report());
    saveReport.mockRejectedValue(new Error("500"));

    await act(async () => expect(await result.current.save()).toBe(false));

    expect(toast.error).toHaveBeenCalledWith("Failed to save report");
  });
});

describe("useReportActions — addendum", () => {
  it("tells the form whether the addendum was added", async () => {
    const { result, addAddendum } = setup(report({ status: "finalized" }));

    await act(async () => expect(await result.current.addAddendum("Links.", "Dr. M")).toBe(true));
    expect(addAddendum).toHaveBeenCalledWith("report-1", "Links.", "Dr. M");

    addAddendum.mockRejectedValue(new Error("500"));
    await act(async () => expect(await result.current.addAddendum("Links.")).toBe(false));
    expect(toast.error).toHaveBeenCalledWith("The addendum could not be saved");
  });
});

describe("useReportActions — export", () => {
  it("downloads the structured report and releases the object URL", async () => {
    const { result } = setup(report());

    await act(async () => result.current.exportStructuredReport("json"));

    expect(exportStructuredReport).toHaveBeenCalledWith("report-1", "json");
    expect(createObjectURL).toHaveBeenCalled();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:report");
    expect(toast.success).toHaveBeenCalledWith("Export successful");
  });

  it.each([
    ["finalized", true, "success", "Report exported and stored in the PACS"],
    ["finalized", false, "warning", "Report exported but not stored"],
    ["draft", false, "success", "Only signed reports are stored in the PACS"],
  ] as const)(
    "says where a %s report went (archived: %s)",
    async (status, isArchived, kind, text) => {
      exportStructuredReport.mockResolvedValue({ blob: new Blob(), isArchived } as never);
      const { result } = setup(report({ status }));

      await act(async () => result.current.exportStructuredReport("dicom"));

      expect(toast[kind]).toHaveBeenCalledWith(expect.stringContaining(text));
    },
  );

  it("does nothing when no report is open", async () => {
    const { result } = setup(null);

    await act(async () => result.current.exportStructuredReport("dicom"));

    expect(exportStructuredReport).not.toHaveBeenCalled();
  });

  it("reports a failed export and leaves no object URL behind", async () => {
    const { result } = setup(report());
    exportStructuredReport.mockRejectedValue(new Error("500"));

    await act(async () => result.current.exportStructuredReport("dicom"));

    expect(toast.error).toHaveBeenCalledWith("Export failed");
    expect(revokeObjectURL).not.toHaveBeenCalled();
  });
});

describe("useReportActions — critical findings", () => {
  const refuseWith = async (status: number, openAlerts: unknown[]) => {
    const view = setup(report());
    view.approveReport.mockRejectedValue(new ApiError("refused", status));
    view.critical.recheck.mockResolvedValue(openAlerts);
    await act(() => view.result.current.approve("Dr. Doe"));
    return view;
  };

  it("says that they have to be acknowledged when signing was refused over them", async () => {
    await refuseWith(422, [{ id: "alert-1" }]);
    expect(toast.error).toHaveBeenLastCalledWith(
      "Not signed: acknowledge the critical findings first.",
    );
  });

  it("does not blame them for another refusal", async () => {
    await refuseWith(422, []);
    expect(toast.error).toHaveBeenLastCalledWith("Approval failed");
  });

  it("reports a failed acknowledgement, but not one that somebody else made first", async () => {
    const { result, critical } = setup(report());
    vi.mocked(toast.error).mockClear();

    critical.acknowledge.mockRejectedValueOnce(new ApiError("done", 409));
    await act(() => result.current.acknowledgeCritical("alert-1"));
    expect(toast.error).not.toHaveBeenCalled();

    critical.acknowledge.mockRejectedValueOnce(new ApiError("down", 500));
    await act(() => result.current.acknowledgeCritical("alert-1"));
    expect(toast.error).toHaveBeenCalledWith("The acknowledgement was not saved.");
  });
});
