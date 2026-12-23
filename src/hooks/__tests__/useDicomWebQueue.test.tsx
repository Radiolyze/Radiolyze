import { describe, it, expect, vi, beforeEach } from "vitest";
import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { orthancClient } from "@/services/orthancClient";
import { reportClient } from "@/services/reportClient";
import { useDicomWebQueue, DICOM_WEB_QUEUE_QUERY_KEY, QUEUE_PAGE_SIZE } from "../useDicomWebQueue";

vi.mock("@/services/orthancClient", () => ({
  orthancClient: { listStudies: vi.fn(), listSeries: vi.fn(), listInstances: vi.fn() },
}));

vi.mock("@/services/reportClient", () => ({
  reportClient: { getReport: vi.fn(), createReport: vi.fn() },
}));

vi.mock("@/lib/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

const listStudies = vi.mocked(orthancClient.listStudies);
const listSeries = vi.mocked(orthancClient.listSeries);
const getReport = vi.mocked(reportClient.getReport);

const studyRecord = (studyId: string, patientId = "pat-1", date = "20260601") => ({
  "0020000D": { Value: [studyId] },
  "00100020": { Value: [patientId] },
  "00080020": { Value: [date] },
});

const reportPayload = (studyId: string) => ({
  id: `report-${studyId}`,
  study_id: studyId,
  patient_id: "pat-1",
  status: "pending",
  findings_text: "",
  impression_text: "",
  qa_status: "pending",
  qa_warnings: [],
  created_at: "2026-06-01T12:00:00+00:00",
  updated_at: "2026-06-01T12:00:00+00:00",
});

function wrapper(client: QueryClient) {
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

// Mirrors the `QueryClient` defaults in `src/App.tsx`, so the caching these
// tests assert is the caching the app actually gets.
const testClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 } } });

function setup(client = testClient(), wantedReportId?: string) {
  const view = renderHook(() => useDicomWebQueue(wantedReportId), { wrapper: wrapper(client) });
  return { ...view, client };
}

beforeEach(() => {
  vi.clearAllMocks();
  listStudies.mockResolvedValue([]);
  listSeries.mockResolvedValue([]);
  getReport.mockImplementation(async (reportId: string) =>
    reportPayload(reportId.replace(/^report-/, "")),
  );
});

describe("useDicomWebQueue", () => {
  it("starts in a loading state and resolves to one queue item per study", async () => {
    listStudies.mockResolvedValue([studyRecord("study-a"), studyRecord("study-b")]);

    const { result } = setup();
    expect(result.current.isLoading).toBe(true);

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.items.map((item) => item.id)).toEqual(["queue-study-a", "queue-study-b"]);
    expect(result.current.items[0].report.id).toBe("report-study-a");
    expect(result.current.error).toBeNull();
  });

  it("reports a load failure with an empty queue", async () => {
    listStudies.mockRejectedValue(new Error("orthanc down"));

    const { result } = setup();

    await waitFor(() => expect(result.current.error).toBe("DICOMweb studies could not be loaded."));
    expect(result.current.items).toEqual([]);
    expect(result.current.isLoading).toBe(false);
  });

  it("serves a second consumer from cache instead of querying Orthanc twice", async () => {
    listStudies.mockResolvedValue([studyRecord("study-a")]);
    const client = testClient();

    const first = setup(client);
    await waitFor(() => expect(first.result.current.items).toHaveLength(1));

    const second = setup(client);

    expect(second.result.current.items).toHaveLength(1);
    expect(second.result.current.isLoading).toBe(false);
    expect(listStudies).toHaveBeenCalledTimes(1);
  });

  it("reloads when the queue key is invalidated", async () => {
    listStudies.mockResolvedValue([studyRecord("study-a")]);
    const client = testClient();

    const { result } = setup(client);
    await waitFor(() => expect(result.current.items).toHaveLength(1));

    listStudies.mockResolvedValue([studyRecord("study-a"), studyRecord("study-b")]);
    await client.invalidateQueries({ queryKey: DICOM_WEB_QUEUE_QUERY_KEY });

    await waitFor(() => expect(result.current.items).toHaveLength(2));
    expect(listStudies).toHaveBeenCalledTimes(2);
  });

  it("keeps a saved report when an earlier reload finishes after the save", async () => {
    listStudies.mockResolvedValue([studyRecord("study-a")]);
    const client = testClient();
    const { result } = setup(client);
    await waitFor(() => expect(result.current.items).toHaveLength(1));

    const saved = {
      ...result.current.items[0].report,
      findingsText: "Gespeichert",
      updatedAt: "2026-06-01T12:05:00+00:00",
    };
    act(() => result.current.updateReport(saved));
    await waitFor(() => expect(result.current.items[0].report.findingsText).toBe("Gespeichert"));

    // The reload still answers with the copy from before the save.
    await act(() => client.invalidateQueries({ queryKey: DICOM_WEB_QUEUE_QUERY_KEY }));

    expect(listStudies).toHaveBeenCalledTimes(2);
    expect(result.current.items[0].report.findingsText).toBe("Gespeichert");
  });

  describe("with more studies than one page", () => {
    // Orthanc answers in no particular order, here the oldest first.
    const TOTAL = QUEUE_PAGE_SIZE + 3;
    const day = (index: number) => String(20260101 + index);
    const newestFirst = Array.from({ length: TOTAL }, (_, i) => `queue-${day(TOTAL - 1 - i)}`);

    beforeEach(() => {
      listStudies.mockResolvedValue(
        Array.from({ length: TOTAL }, (_, i) => studyRecord(day(i), "pat-1", day(i))),
      );
    });

    it("starts with the newest and says how many are missing", async () => {
      const { result } = setup();
      await waitFor(() => expect(result.current.items).toHaveLength(QUEUE_PAGE_SIZE));
      expect(result.current.items.map((item) => item.id)).toEqual(
        newestFirst.slice(0, QUEUE_PAGE_SIZE),
      );
      expect(result.current.remainingCount).toBe(3);
      // Only what is shown costs further requests.
      expect(listSeries).toHaveBeenCalledTimes(QUEUE_PAGE_SIZE);

      act(() => result.current.loadMore());
      await waitFor(() => expect(result.current.items).toHaveLength(TOTAL));
      expect(result.current.items.map((item) => item.id)).toEqual(newestFirst);
      expect(result.current.remainingCount).toBe(0);
      expect(listStudies).toHaveBeenCalledTimes(1);
    });

    it("loads the report asked for, however old, and only once", async () => {
      const { result } = setup(testClient(), `report-${day(0)}`);
      await waitFor(() => expect(result.current.items).toHaveLength(QUEUE_PAGE_SIZE + 1));
      expect(result.current.items[QUEUE_PAGE_SIZE].id).toBe(`queue-${day(0)}`);

      act(() => result.current.loadMore());
      await waitFor(() => expect(result.current.items).toHaveLength(TOTAL));
      expect(new Set(result.current.items.map((item) => item.id)).size).toBe(TOTAL);
    });
  });

  it("leaves out series without images", async () => {
    listStudies.mockResolvedValue([studyRecord("study-a")]);
    listSeries.mockResolvedValue([
      { "0020000E": { Value: ["sr"] }, "00080060": { Value: ["SR"] } },
      { "0020000E": { Value: ["mr"] }, "00080060": { Value: ["MR"] } },
    ]);
    vi.mocked(orthancClient.listInstances).mockResolvedValue([]);

    const { result } = setup();
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    expect(result.current.items[0].study.series.map((series) => series.id)).toEqual(["mr"]);
  });
});
