import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";
import { pollInferenceResult } from "../reporting/inferenceHelpers";

// --- Mocks ---

const getStatusMock = vi.fn();
vi.mock("@/services/inferenceClient", () => ({
  inferenceClient: { getStatus: (...args: unknown[]) => getStatusMock(...args) },
}));

let listener: ((payload: { aiStatus?: string }) => void) | undefined;
vi.mock("@/hooks/useWebSocket", () => ({
  subscribeReportStatus: (_id: string, next: typeof listener) => {
    listener = next;
    return () => (listener = undefined);
  },
}));

// --- Helpers ---

const makeGetStatusResponse = (status: string, result?: unknown, error?: string) => ({
  status,
  result,
  error,
});

describe("pollInferenceResult", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    getStatusMock.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns result when status is "finished"', async () => {
    getStatusMock.mockResolvedValue(makeGetStatusResponse("finished", { summary: "All clear" }));

    const promise = pollInferenceResult("job-1");
    await vi.runAllTimersAsync();

    await expect(promise).resolves.toEqual({ summary: "All clear" });
  });

  it('throws when status is "failed"', async () => {
    getStatusMock.mockResolvedValue(makeGetStatusResponse("failed", null, "Model error"));

    const promise = pollInferenceResult("job-err");
    // Attach rejection handler before running timers to avoid unhandled rejection
    const assertion = expect(promise).rejects.toThrow("Model error");
    await vi.runAllTimersAsync();
    await assertion;
  });

  it("calls onStatus callback on status transitions", async () => {
    const onStatus = vi.fn();
    getStatusMock
      .mockResolvedValueOnce(makeGetStatusResponse("queued"))
      .mockResolvedValueOnce(makeGetStatusResponse("started"))
      .mockResolvedValue(makeGetStatusResponse("finished", { summary: "done" }));

    const promise = pollInferenceResult("job-status", onStatus);
    await vi.runAllTimersAsync();
    await promise;

    expect(onStatus).toHaveBeenCalledWith("queued");
    expect(onStatus).toHaveBeenCalledWith("processing");
  });

  it("asks right away when the socket reports something about the AI", async () => {
    getStatusMock
      .mockResolvedValueOnce(makeGetStatusResponse("started"))
      .mockResolvedValue(makeGetStatusResponse("finished", { summary: "done" }));

    const promise = pollInferenceResult("job-ws", undefined, "report-1");
    await vi.advanceTimersByTimeAsync(10);
    expect(getStatusMock).toHaveBeenCalledTimes(1);

    listener?.({ aiStatus: "idle" });
    await vi.advanceTimersByTimeAsync(10);
    await expect(promise).resolves.toEqual({ summary: "done" });
    expect(listener).toBeUndefined();
  });

  it("does not take an event for the result: a QA check says idle as well", async () => {
    getStatusMock.mockResolvedValue(makeGetStatusResponse("started"));
    const promise = pollInferenceResult("job-qa", undefined, "report-1");
    await vi.advanceTimersByTimeAsync(10);
    listener?.({ aiStatus: "idle" });
    await vi.advanceTimersByTimeAsync(10);

    getStatusMock.mockResolvedValue(makeGetStatusResponse("finished", { summary: "done" }));
    await vi.advanceTimersByTimeAsync(4_000);
    await expect(promise).resolves.toEqual({ summary: "done" });
  });

  it("waits as long as the backend says that the job is waiting", async () => {
    getStatusMock.mockResolvedValue(makeGetStatusResponse("queued"));
    const promise = pollInferenceResult("job-long");
    await vi.advanceTimersByTimeAsync(20 * 60_000);

    getStatusMock.mockResolvedValue(makeGetStatusResponse("finished", { summary: "done" }));
    await vi.advanceTimersByTimeAsync(2_000);
    await expect(promise).resolves.toEqual({ summary: "done" });
  });
});
