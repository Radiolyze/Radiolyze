import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reportClient, type CriticalAlert } from "@/services/reportClient";
import { useCriticalFindings } from "../useCriticalFindings";

vi.mock("@/services/reportClient", () => ({
  reportClient: { checkCriticalFindings: vi.fn(), acknowledgeCriticalAlert: vi.fn() },
}));

const check = vi.mocked(reportClient.checkCriticalFindings);
const acknowledge = vi.mocked(reportClient.acknowledgeCriticalAlert);

const alert = (over: Partial<CriticalAlert> = {}): CriticalAlert => ({
  id: "alert-1",
  report_id: "a",
  finding_type: "Pneumothorax",
  severity: "critical",
  notified_at: "2026-12-22T10:00:00+00:00",
  ...over,
});

const setup = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(({ id, version }) => useCriticalFindings(id, version), {
    wrapper,
    initialProps: { id: "a", version: "1" },
  });
};

beforeEach(() => vi.resetAllMocks());

describe("useCriticalFindings", () => {
  it("checks every saved version and keeps the warning up meanwhile", async () => {
    check.mockResolvedValueOnce([alert()]).mockReturnValue(new Promise(() => {}));
    const { result, rerender } = setup();
    await waitFor(() => expect(result.current.alerts).toHaveLength(1));

    rerender({ id: "a", version: "2" });
    expect(check).toHaveBeenCalledTimes(2);
    expect(result.current.alerts).toHaveLength(1);
  });

  it("never shows the warning of the last patient with the next one", async () => {
    check.mockResolvedValueOnce([alert()]).mockReturnValue(new Promise(() => {}));
    const { result, rerender } = setup();
    await waitFor(() => expect(result.current.alerts).toHaveLength(1));

    rerender({ id: "b", version: "1" });
    expect(result.current.alerts).toEqual([]);
  });

  it("tells a failed check from one without findings", async () => {
    check.mockRejectedValue(new Error("down"));
    const { result } = setup();
    await waitFor(() => expect(result.current.isUnchecked).toBe(true));
  });

  it("shows the current state after an acknowledgement, also a refused one", async () => {
    check
      .mockResolvedValueOnce([alert()])
      .mockResolvedValue([alert({ acknowledged_at: "2026-12-22T10:05:00+00:00" })]);
    acknowledge.mockRejectedValue(new Error("already acknowledged"));
    const { result } = setup();
    await waitFor(() => expect(result.current.alerts).toHaveLength(1));

    await act(() => result.current.acknowledge("alert-1").catch(() => undefined));
    await waitFor(() => expect(result.current.alerts[0].acknowledged_at).toBeTruthy());
    expect(await result.current.recheck()).toEqual([]);
  });
});
