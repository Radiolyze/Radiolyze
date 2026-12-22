import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import type { AIStatus, FindingBox, ImageRef, Report } from "@/types/radiology";
import { inferenceClient } from "@/services/inferenceClient";
import { extractInferenceFindings, pollInferenceResult } from "@/hooks/reporting/inferenceHelpers";
import { useReportStore } from "@/hooks/reporting/useReportStore";
import { useWorkspaceInference } from "../useWorkspaceInference";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

vi.mock("@/services/inferenceClient", () => ({
  inferenceClient: { queueLocalize: vi.fn() },
}));

vi.mock("@/hooks/reporting/inferenceHelpers", () => ({
  pollInferenceResult: vi.fn(),
  extractInferenceFindings: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

const queueLocalize = vi.mocked(inferenceClient.queueLocalize);
const poll = vi.mocked(pollInferenceResult);
const extractFindings = vi.mocked(extractInferenceFindings);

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

const imageRef: ImageRef = {
  studyId: "study-1",
  seriesId: "series-1",
  instanceId: "instance-1",
  frameIndex: 0,
  stackIndex: 0,
  wadoUrl: "wado://instance-1",
};

interface SetupOverrides {
  report?: Report | null;
  findings?: string;
  imageRefs?: ImageRef[];
  priorImageRefs?: ImageRef[];
  liveAiStatus?: AIStatus;
  studyId?: string;
}

const setup = (overrides: SetupOverrides = {}) => {
  const initial =
    overrides.report === undefined
      ? report({ findingsText: overrides.findings ?? "Befund" })
      : overrides.report;
  const generateImpression = vi.fn().mockResolvedValue("Beurteilung");
  const analyzeImages = vi
    .fn()
    .mockResolvedValue({ findings: "KI-Befund", impression: "KI-Beurteilung" });
  const runQAChecks = vi.fn().mockResolvedValue(undefined);

  const { result } = renderHook(
    ({ live }: { live?: AIStatus }) => {
      const store = useReportStore();
      const inference = useWorkspaceInference({
        report: store.report,
        store,
        studyId: "studyId" in overrides ? overrides.studyId : "study-1",
        imageRefs: overrides.imageRefs ?? [imageRef],
        priorImageRefs: overrides.priorImageRefs ?? [],
        includeAllFrames: false,
        generateImpression,
        analyzeImages,
        runQAChecks,
        liveAiStatus: live,
      });
      return { ...inference, store };
    },
    { initialProps: { live: overrides.liveAiStatus } },
  );
  if (initial) act(() => result.current.store.openReport(initial));

  return { result, generateImpression, analyzeImages, runQAChecks };
};

/** A job that finishes when told to. */
const pendingJob = <T,>() => {
  let finish!: (value: T) => void;
  const promise = new Promise<T>((resolve) => (finish = resolve));
  return { promise, finish };
};

beforeEach(() => {
  vi.clearAllMocks();
  queueLocalize.mockResolvedValue({ job_id: "job-1" } as never);
  poll.mockResolvedValue({} as never);
  extractFindings.mockReturnValue([]);
});

describe("useWorkspaceInference — status", () => {
  it("is idle with nothing running and nothing reported", () => {
    const { result } = setup();

    expect(result.current.aiStatus).toBe("idle");
    expect(result.current.isGenerating).toBe(false);
  });

  it("shows a job started elsewhere, reported over the WebSocket", () => {
    const { result } = setup({ liveAiStatus: "processing" });

    expect(result.current.aiStatus).toBe("processing");
    expect(result.current.isGenerating).toBe(true);
  });

  it("treats queued as generating too", () => {
    const { result } = setup({ liveAiStatus: "queued" });
    expect(result.current.isGenerating).toBe(true);
  });

  it("lets a live error through even with no local job", () => {
    const { result } = setup({ liveAiStatus: "error" });

    expect(result.current.aiStatus).toBe("error");
    expect(result.current.isGenerating).toBe(false);
  });

  it("prefers the local status once a local job has failed", async () => {
    const { result, generateImpression } = setup();
    generateImpression.mockRejectedValue(new Error("boom"));

    await act(async () => result.current.generateImpression());

    expect(result.current.aiStatus).toBe("error");
  });

  it("keeps the status with the report it belongs to", async () => {
    const { result, generateImpression } = setup();
    generateImpression.mockRejectedValue(new Error("boom"));

    await act(async () => result.current.generateImpression());
    expect(result.current.aiStatus).toBe("error");

    act(() => result.current.store.openReport(report({ id: "report-2" })));
    expect(result.current.aiStatus).toBe("idle");
  });
});

describe("useWorkspaceInference — impression from findings", () => {
  it("writes the result into the draft and runs QA over the pair", async () => {
    const { result, generateImpression, runQAChecks } = setup();

    await act(async () => result.current.generateImpression());

    expect(generateImpression).toHaveBeenCalledWith(
      "Befund",
      expect.objectContaining({ imageRefs: [imageRef], includeAllFrames: false }),
    );
    expect(result.current.store.unsaved).toEqual({ impression: "Beurteilung" });
    expect(runQAChecks).toHaveBeenCalledWith({
      reportId: "report-1",
      findingsText: "Befund",
      impressionText: "Beurteilung",
    });
  });

  it("refuses to run on empty findings", async () => {
    const { result, generateImpression } = setup({ findings: "   " });

    await act(async () => result.current.generateImpression());

    expect(generateImpression).not.toHaveBeenCalled();
  });

  it("refuses to start a second job while one is running", async () => {
    const { result, generateImpression } = setup({ liveAiStatus: "processing" });

    await act(async () => result.current.generateImpression());

    expect(generateImpression).not.toHaveBeenCalled();
  });

  it("surfaces a failure without running QA on a result it never got", async () => {
    const { result, generateImpression, runQAChecks } = setup();
    generateImpression.mockRejectedValue(new Error("boom"));

    await act(async () => result.current.generateImpression());

    expect(toast.error).toHaveBeenCalledWith("AI generation failed");
    expect(runQAChecks).not.toHaveBeenCalled();
  });
});

describe("useWorkspaceInference — full image read", () => {
  it("fills both empty fields and runs QA over what came back", async () => {
    const { result, runQAChecks } = setup({ findings: "" });

    await act(async () => result.current.analyzeImages());

    expect(result.current.store.unsaved).toEqual({
      findings: "KI-Befund",
      impression: "KI-Beurteilung",
    });
    expect(runQAChecks).toHaveBeenCalledWith({
      reportId: "report-1",
      findingsText: "KI-Befund",
      impressionText: "KI-Beurteilung",
    });
    expect(toast.success).toHaveBeenCalledWith("AI analysis complete");
  });

  it("refuses when the viewer has loaded no images at all", async () => {
    const { result, analyzeImages } = setup({ imageRefs: [], priorImageRefs: [] });

    await act(async () => result.current.analyzeImages());

    expect(analyzeImages).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("No images available to analyse");
  });

  it("runs on priors alone when only they are loaded", async () => {
    const { result, analyzeImages } = setup({ imageRefs: [], priorImageRefs: [imageRef] });

    await act(async () => result.current.analyzeImages());

    expect(analyzeImages).toHaveBeenCalled();
  });

  it("clears the in-progress flag after a failure", async () => {
    const { result, analyzeImages } = setup();
    analyzeImages.mockRejectedValue(new Error("boom"));

    await act(async () => result.current.analyzeImages());

    await waitFor(() => expect(result.current.isAnalyzingImages).toBe(false));
    expect(toast.error).toHaveBeenCalledWith("AI generation failed");
  });
});

describe("useWorkspaceInference — single frame", () => {
  const boxOn = (label: string, instanceId = imageRef.instanceId): FindingBox => ({
    image: { ...imageRef, instanceId },
    box_2d: [1, 2, 3, 4],
    label,
  });

  it("replaces the findings of that image and keeps those of others", async () => {
    extractFindings.mockReturnValue([boxOn("Nodule")]);
    const { result } = setup({
      report: report({ inferenceFindings: [boxOn("Previous run"), boxOn("Other", "other")] }),
    });

    await act(async () => result.current.analyzeFrame(imageRef));

    expect(queueLocalize).toHaveBeenCalledWith({
      reportId: "report-1",
      studyId: "study-1",
      imageRef,
    });
    expect(extractFindings).toHaveBeenCalledWith(expect.anything(), imageRef);
    expect(toast.success).toHaveBeenCalledWith(
      expect.stringMatching(/^1 AI finding marked on image 1 of series/),
    );

    const findings = result.current.store.report?.inferenceFindings;
    expect(findings?.map(({ label }) => label)).toEqual(["Other", "Nodule"]);
  });

  it("says so when the frame held nothing, and removes the boxes of the last run", async () => {
    extractFindings.mockReturnValue(undefined);
    const { result } = setup({ report: report({ inferenceFindings: [boxOn("Previous run")] }) });

    await act(async () => result.current.analyzeFrame(imageRef));

    expect(toast.info).toHaveBeenCalledWith(
      expect.stringMatching(/^No AI findings on image 1 of series/),
    );
    expect(result.current.store.report?.inferenceFindings).toEqual([]);
  });

  it("refuses without a report or a study to attribute the job to", async () => {
    const { result } = setup({ report: null });

    await act(async () => result.current.analyzeFrame(imageRef));

    expect(queueLocalize).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("No report selected");
  });

  it("treats a queued job with no id as a failure", async () => {
    queueLocalize.mockResolvedValue({} as never);
    const { result } = setup();

    await act(async () => result.current.analyzeFrame(imageRef));

    expect(poll).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("Frame analysis failed");
    expect(result.current.aiStatus).toBe("error");
  });

  it("accepts the camelCase job id the backend also returns", async () => {
    queueLocalize.mockResolvedValue({ jobId: "job-2" } as never);
    const { result } = setup();

    await act(async () => result.current.analyzeFrame(imageRef));

    expect(poll).toHaveBeenCalledWith("job-2", expect.any(Function));
  });

  it("clears the in-progress flag after a failure", async () => {
    poll.mockRejectedValue(new Error("timeout"));
    const { result } = setup();

    await act(async () => result.current.analyzeFrame(imageRef));

    await waitFor(() => expect(result.current.isAnalyzingFrame).toBe(false));
  });
});

describe("useWorkspaceInference — while the user moves on", () => {
  it("puts the result into the report it was started for, not the open one", async () => {
    const { result, analyzeImages, runQAChecks } = setup({ findings: "" });
    const job = pendingJob<{ findings: string; impression: string }>();
    analyzeImages.mockReturnValue(job.promise);

    let run!: Promise<void>;
    act(() => {
      run = result.current.analyzeImages();
    });
    act(() => result.current.store.openReport(report({ id: "report-2", studyId: "study-2" })));
    // The other patient's job does not block this one.
    expect(result.current.isAnalyzingImages).toBe(false);
    expect(result.current.isGenerating).toBe(false);

    await act(async () => {
      job.finish({ findings: "Befund A", impression: "Beurteilung A" });
      await run;
    });

    expect(result.current.store.texts).toEqual({ findings: "", impression: "" });
    expect(result.current.store.getTexts("report-1")).toEqual({
      findings: "Befund A",
      impression: "Beurteilung A",
    });
    expect(runQAChecks).toHaveBeenCalledWith(expect.objectContaining({ reportId: "report-1" }));
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("adds localized findings to the report the frame belongs to", async () => {
    extractFindings.mockReturnValue([{ image: imageRef, box_2d: [1, 2, 3, 4], label: "Nodule" }]);
    const job = pendingJob<never>();
    poll.mockReturnValue(job.promise);
    const { result } = setup();

    let run!: Promise<void>;
    act(() => {
      run = result.current.analyzeFrame(imageRef);
    });
    act(() => result.current.store.openReport(report({ id: "report-2" })));
    await act(async () => {
      job.finish({} as never);
      await run;
    });

    expect(result.current.store.report?.inferenceFindings).toBeUndefined();
    expect(result.current.store.getReport("report-1")?.inferenceFindings).toHaveLength(1);
  });

  it("does not replace text that was edited while the job ran", async () => {
    const { result, analyzeImages } = setup({ findings: "" });
    const job = pendingJob<{ findings: string; impression: string }>();
    analyzeImages.mockReturnValue(job.promise);

    let run!: Promise<void>;
    act(() => {
      run = result.current.analyzeImages();
    });
    act(() => result.current.store.editText("report-1", "findings", "Von Hand"));
    await act(async () => {
      job.finish({ findings: "KI-Befund", impression: "KI-Beurteilung" });
      await run;
    });

    expect(result.current.store.texts).toEqual({
      findings: "Von Hand",
      impression: "KI-Beurteilung",
    });
    expect(toast.info).toHaveBeenCalledTimes(1);
  });

  it("does not refill a field that was emptied while the job ran", async () => {
    const { result, generateImpression } = setup({
      report: report({ findingsText: "Befund", impressionText: "Alt" }),
    });
    const job = pendingJob<string>();
    generateImpression.mockReturnValue(job.promise);

    let run!: Promise<void>;
    act(() => {
      run = result.current.generateImpression();
    });
    act(() => result.current.store.editText("report-1", "impression", ""));
    await act(async () => {
      job.finish("Beurteilung");
      await run;
    });

    expect(result.current.store.texts.impression).toBe("");
  });

  it("leaves a report alone that was signed while the job ran", async () => {
    const { result, generateImpression, runQAChecks } = setup();
    const job = pendingJob<string>();
    generateImpression.mockReturnValue(job.promise);

    let run!: Promise<void>;
    act(() => {
      run = result.current.generateImpression();
    });
    act(() =>
      result.current.store.updateReport("report-1", (prev) => ({ ...prev, status: "finalized" })),
    );
    await act(async () => {
      job.finish("Beurteilung");
      await run;
    });

    expect(result.current.store.unsaved).toEqual({});
    expect(runQAChecks).not.toHaveBeenCalled();
  });

  it("starts nothing for a signed report", async () => {
    const { result, analyzeImages, generateImpression } = setup({
      report: report({ status: "finalized", findingsText: "Befund" }),
    });

    await act(async () => result.current.analyzeImages());
    await act(async () => result.current.generateImpression());

    expect(analyzeImages).not.toHaveBeenCalled();
    expect(generateImpression).not.toHaveBeenCalled();
  });
});

describe("useWorkspaceInference — text that is already there", () => {
  const written = { findingsText: "Befund", impressionText: "Von Hand" };
  const lastUndo = () =>
    (vi.mocked(toast.info).mock.lastCall![1]!.action as unknown as { onClick: () => void }).onClick;

  it("keeps a written impression and says where the suggestion is", async () => {
    const { result, runQAChecks } = setup({ report: report(written) });

    await act(async () => result.current.generateImpression());

    expect(result.current.store.unsaved).toEqual({});
    expect(toast.info).toHaveBeenCalledWith(
      "Your text was not replaced. The AI suggestion is in the AI Analysis section.",
    );
    expect(runQAChecks).toHaveBeenCalledWith(
      expect.objectContaining({ findingsText: "Befund", impressionText: "Von Hand" }),
    );
  });

  it("keeps written findings and fills only the empty impression", async () => {
    const { result } = setup({ findings: "Befund" });

    await act(async () => result.current.analyzeImages());

    expect(result.current.store.texts).toEqual({
      findings: "Befund",
      impression: "KI-Beurteilung",
    });
  });

  it("appends the suggestion to either field on request", () => {
    const { result } = setup({ report: report({ ...written, inferenceSummary: "KI-Text" }) });

    act(() => result.current.takeSuggestion("findings", "append"));
    act(() => result.current.takeSuggestion("impression", "append"));

    expect(result.current.store.unsaved).toEqual({
      findings: "Befund\n\nKI-Text",
      impression: "Von Hand\n\nKI-Text",
    });
  });

  it("replaces unsaved text on request and can bring it back", () => {
    const { result } = setup({ report: report({ ...written, inferenceSummary: "KI-Text" }) });
    act(() => result.current.store.editText("report-1", "impression", "Ungespeichert"));

    act(() => result.current.takeSuggestion("impression", "replace"));
    expect(result.current.store.unsaved).toEqual({ impression: "KI-Text" });

    act(() => lastUndo()());
    expect(result.current.store.unsaved).toEqual({ impression: "Ungespeichert" });
  });

  it("does not undo over text edited after the replacement", () => {
    const { result } = setup({ report: report({ ...written, inferenceSummary: "KI-Text" }) });
    act(() => result.current.takeSuggestion("impression", "replace"));
    act(() => result.current.store.editText("report-1", "impression", "KI-Text, korrigiert"));

    act(() => lastUndo()());

    expect(result.current.store.texts.impression).toBe("KI-Text, korrigiert");
  });

  it("takes nothing into a signed report", () => {
    const { result } = setup({
      report: report({ ...written, inferenceSummary: "KI-Text", status: "finalized" }),
    });

    act(() => result.current.takeSuggestion("impression", "replace"));

    expect(result.current.store.unsaved).toEqual({});
  });
});
