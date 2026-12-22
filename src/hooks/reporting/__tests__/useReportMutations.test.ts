import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { ApiError } from "@/services/apiClient";
import { reportClient, type ReportResponsePayload } from "@/services/reportClient";
import { mapReportResponse } from "@/services/reportMapping";
import { useReportMutations } from "../useReportMutations";
import { useReportStore } from "../useReportStore";

vi.mock("@/services/reportClient", () => ({
  reportClient: {
    getReport: vi.fn(),
    updateReport: vi.fn(),
    finalizeReport: vi.fn(),
    recordView: vi.fn(),
    addAddendum: vi.fn(),
  },
}));

const getReport = vi.mocked(reportClient.getReport);
const updateReport = vi.mocked(reportClient.updateReport);
const finalizeReport = vi.mocked(reportClient.finalizeReport);
const addAddendum = vi.mocked(reportClient.addAddendum);

let minute = 0;
const payload = (overrides: Partial<ReportResponsePayload> = {}): ReportResponsePayload => ({
  id: "rep-1",
  version: "v1",
  study_id: "study-1",
  patient_id: "pat-1",
  status: "draft",
  findings_text: "Befund",
  impression_text: "Beurteilung",
  created_at: "2026-07-01T12:00:00+00:00",
  updated_at: `2026-07-01T12:${String(minute++).padStart(2, "0")}:00+00:00`,
  qa_status: "pending",
  qa_warnings: [],
  ...overrides,
});

function setup() {
  const onServerReport = vi.fn();
  const { result } = renderHook(() => {
    const store = useReportStore();
    return { store, ...useReportMutations({ store, onServerReport }) };
  });
  act(() => result.current.store.openReport(mapReportResponse(payload())));
  return { result, onServerReport };
}

beforeEach(() => {
  vi.resetAllMocks();
  minute = 0;
});

describe("saveReport", () => {
  it("saves both edited texts in one request, against the version they started from", async () => {
    const { result, onServerReport } = setup();
    updateReport.mockResolvedValue(
      payload({ version: "v2", findings_text: "F", impression_text: "I" }),
    );
    act(() => {
      result.current.store.editText("rep-1", "findings", "F");
      result.current.store.editText("rep-1", "impression", "I");
    });

    await act(() => result.current.saveReport("rep-1"));

    expect(updateReport).toHaveBeenCalledTimes(1);
    expect(updateReport).toHaveBeenCalledWith(
      "rep-1",
      { findingsText: "F", impressionText: "I" },
      "v1",
    );
    expect(result.current.store.unsaved).toEqual({});
    expect(result.current.store.texts).toEqual({ findings: "F", impression: "I" });
    expect(onServerReport).toHaveBeenCalledWith(expect.objectContaining({ findingsText: "F" }));
  });

  it("sends nothing when nothing is unsaved", async () => {
    const { result } = setup();
    await act(async () => expect(await result.current.saveReport("rep-1")).toBeNull());
    expect(updateReport).not.toHaveBeenCalled();
  });

  it("puts the answer into the report that was saved, not the one open by then", async () => {
    const { result } = setup();
    let answer!: (value: ReportResponsePayload) => void;
    updateReport.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    act(() => result.current.store.editText("rep-1", "findings", "F"));

    let save!: Promise<unknown>;
    await act(async () => {
      save = result.current.saveReport("rep-1");
    });
    expect(result.current.isSaving).toBe(true);
    act(() => result.current.store.openReport(mapReportResponse(payload({ id: "rep-2" }))));
    expect(result.current.isSaving).toBe(false);
    await act(async () => {
      answer(payload({ version: "v2", findings_text: "F" }));
      await save;
    });

    expect(result.current.store.report?.id).toBe("rep-2");
    expect(result.current.store.texts.findings).toBe("Befund");
    expect(result.current.store.getReport("rep-1")?.findingsText).toBe("F");
  });

  it("keeps the text and shows the other version when it was changed elsewhere", async () => {
    const { result } = setup();
    updateReport.mockRejectedValue(new ApiError("Conflict", 409));
    getReport.mockResolvedValue(payload({ version: "v9", findings_text: "Von anderswo" }));
    act(() => result.current.store.editText("rep-1", "findings", "Mein Text"));

    await act(() => expect(result.current.saveReport("rep-1")).rejects.toThrow("Conflict"));

    expect(result.current.store.texts.findings).toBe("Mein Text");
    expect(result.current.store.report?.findingsText).toBe("Von anderswo");
    expect(result.current.store.hasConflict).toBe(true);
    expect(result.current.isSaving).toBe(false);
  });

  it("keeps the text when the request fails", async () => {
    const { result } = setup();
    updateReport.mockRejectedValue(new Error("network down"));
    act(() => result.current.store.editText("rep-1", "findings", "Mein Text"));

    await act(() => expect(result.current.saveReport("rep-1")).rejects.toThrow("network down"));

    expect(result.current.store.unsaved).toEqual({ findings: "Mein Text" });
    expect(getReport).not.toHaveBeenCalled();
  });
});

describe("approveReport", () => {
  it("saves the unsaved impression first, then signs that version", async () => {
    const { result } = setup();
    updateReport.mockResolvedValue(payload({ version: "v2", impression_text: "Korrigiert" }));
    finalizeReport.mockResolvedValue(
      payload({ version: "v2", impression_text: "Korrigiert", status: "finalized" }),
    );
    act(() => result.current.store.editText("rep-1", "impression", "Korrigiert"));

    await act(() => result.current.approveReport("rep-1", "Dr. Meier"));

    expect(updateReport).toHaveBeenCalledWith("rep-1", { impressionText: "Korrigiert" }, "v1");
    expect(reportClient.recordView).toHaveBeenCalledWith("rep-1", "v2");
    expect(finalizeReport).toHaveBeenCalledWith("rep-1", "Dr. Meier", "v2");
    expect(result.current.store.report?.status).toBe("finalized");
  });

  it("does not sign when saving failed", async () => {
    const { result } = setup();
    updateReport.mockRejectedValue(new Error("network down"));
    act(() => result.current.store.editText("rep-1", "impression", "Korrigiert"));

    await act(() => expect(result.current.approveReport("rep-1")).rejects.toThrow());

    expect(finalizeReport).not.toHaveBeenCalled();
  });

  it("waits for a save that is still running", async () => {
    const { result } = setup();
    let answer!: (value: ReportResponsePayload) => void;
    updateReport.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    finalizeReport.mockResolvedValue(payload({ version: "v2", status: "finalized" }));
    act(() => result.current.store.editText("rep-1", "findings", "F"));

    await act(async () => {
      const save = result.current.saveReport("rep-1");
      const approve = result.current.approveReport("rep-1");
      await Promise.resolve();
      expect(finalizeReport).not.toHaveBeenCalled();
      answer(payload({ version: "v2", findings_text: "F" }));
      await Promise.all([save, approve]);
    });

    expect(finalizeReport).toHaveBeenCalledWith("rep-1", undefined, "v2");
  });

  it("loads the verdict when the backend finds the report unfit to sign", async () => {
    const { result } = setup();
    finalizeReport.mockRejectedValue(new ApiError("Unprocessable", 422));
    getReport.mockResolvedValue(payload({ qa_status: "fail" }));

    await act(() => expect(result.current.approveReport("rep-1")).rejects.toThrow());

    expect(result.current.store.report?.qaStatus).toBe("fail");
  });
});

describe("addAddendum", () => {
  it("shows the addenda the backend answers with", async () => {
    const { result } = setup();
    addAddendum.mockResolvedValue(
      payload({
        status: "finalized",
        addenda: [
          {
            id: "add-1",
            report_id: "rep-1",
            text: "Links.",
            author_name: "dr.meier",
            created_at: "2026-07-02T08:00:00+00:00",
          },
        ],
      }),
    );

    await act(() => result.current.addAddendum("rep-1", "Links.", "dr.meier"));

    expect(addAddendum).toHaveBeenCalledWith("rep-1", "Links.", "dr.meier");
    expect(result.current.store.report?.addenda).toEqual([
      expect.objectContaining({ text: "Links.", authorName: "dr.meier" }),
    ]);
  });
});
