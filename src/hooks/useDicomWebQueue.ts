import i18n from "@/i18n";
import { useCallback, useEffect, useMemo } from "react";
import {
  replaceEqualDeep,
  useInfiniteQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import type { Patient, QueueItem, Report, Series, Study } from "@/types/radiology";
import { orthancClient } from "@/services/orthancClient";
import { ApiError } from "@/services/apiClient";
import { reportClient } from "@/services/reportClient";
import { mapReportResponse } from "@/services/reportMapping";
import type { DicomJsonRecord } from "@/services/dicomWebMapping";
import {
  compareStudyRecords,
  isImageSeries,
  mapSeriesRecordToSeries,
  mapStudyRecordToPatient,
  mapStudyRecordToStudy,
} from "@/services/dicomWebMapping";
import { mockQueueItems } from "@/data/mockData";
import { logger } from "@/lib/logger";

export const DICOM_WEB_QUEUE_QUERY_KEY = ["dicomWebQueue"] as const;

// Shared so that "no queue yet" keeps a stable identity across renders — the
// consumers memoize on it.
const EMPTY_QUEUE: QueueItem[] = [];

/** How many studies are loaded at once, each with its series and its report. */
export const QUEUE_PAGE_SIZE = 25;

interface ListedStudy {
  study: Study;
  patient: Patient;
}

interface QueuePage {
  items: QueueItem[];
  /** Studies the PACS has besides those loaded so far, newest first. */
  remaining: ListedStudy[];
}

type QueueData = InfiniteData<QueuePage, ListedStudy[] | null>;

const allowMockFallback = import.meta.env.VITE_ALLOW_MOCK_FALLBACK === "true";

const buildReport = (study: Study): Report => {
  const now = new Date().toISOString();
  return {
    id: `report-${study.id}`,
    studyId: study.id,
    patientId: study.patientId,
    status: "pending",
    findingsText: "",
    impressionText: "",
    createdAt: now,
    updatedAt: now,
    qaStatus: "pending",
    qaWarnings: [],
    aiStatus: "idle",
  };
};

const countSeriesInstances = async (studyId: string, seriesId: string): Promise<number> => {
  try {
    const response = await orthancClient.listInstances(studyId, seriesId);
    const instances = Array.isArray(response)
      ? response
      : Array.isArray((response as { Instances?: unknown[] }).Instances)
        ? (response as { Instances: unknown[] }).Instances
        : [];

    // Count total frames across all instances
    let totalFrames = 0;
    for (const instance of instances) {
      if (!instance || typeof instance !== "object") {
        totalFrames += 1;
        continue;
      }
      const record = instance as Record<string, unknown>;
      // Check NumberOfFrames tag (00280008)
      const framesTag = record["00280008"] as { Value?: unknown[] } | undefined;
      const framesValue = framesTag?.Value?.[0];
      const frames =
        typeof framesValue === "number"
          ? framesValue
          : typeof framesValue === "string"
            ? parseInt(framesValue, 10)
            : 1;
      totalFrames += Number.isFinite(frames) && frames > 0 ? frames : 1;
    }
    return totalFrames || instances.length || 1;
  } catch (err) {
    logger.debug("[useDicomWebQueue] Failed to count series instances, defaulting to 1", err);
    return 1;
  }
};

const resolveSeries = async (studyId: string): Promise<Series[]> => {
  const response = await orthancClient.listSeries(studyId);
  const rawSeries = Array.isArray(response)
    ? response
    : Array.isArray((response as { Series?: unknown[] }).Series)
      ? (response as { Series: unknown[] }).Series
      : [];

  const mappedSeries = rawSeries
    .map((entry) => mapSeriesRecordToSeries(entry as DicomJsonRecord, studyId))
    .filter((series): series is Series => series !== null && isImageSeries(series));

  // If frameCount is missing or 1, fetch actual instance count
  const seriesWithFrameCounts = await Promise.all(
    mappedSeries.map(async (series) => {
      if (series.frameCount > 1) {
        return series;
      }
      const actualFrameCount = await countSeriesInstances(studyId, series.id);
      return { ...series, frameCount: actualFrameCount };
    }),
  );

  return seriesWithFrameCounts;
};

const resolveReport = async (study: Study, patientId: string): Promise<Report> => {
  const reportId = reportIdOf(study);

  try {
    const response = await reportClient.getReport(reportId);
    return mapReportResponse(response);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      try {
        const response = await reportClient.createReport({
          reportId,
          studyId: study.id,
          patientId,
          status: "pending",
          findingsText: "",
          impressionText: "",
        });
        return mapReportResponse(response);
      } catch (createError) {
        if (allowMockFallback) {
          logger.warn("Report create failed, using local report fallback.", createError);
          return buildReport(study);
        }
        throw createError;
      }
    }

    if (allowMockFallback) {
      logger.warn("Report fetch failed, using local report fallback.", error);
      return buildReport(study);
    }
    throw error;
  }
};

const reportIdOf = (study: Study) => `report-${study.id}`;

const listStudies = async (): Promise<ListedStudy[]> => {
  const response = await orthancClient.listStudies();
  const records = Array.isArray(response) ? (response as DicomJsonRecord[]) : [];

  return [...records].sort(compareStudyRecords).flatMap((record) => {
    const studyId = record["0020000D"]?.Value?.[0] as string | undefined;
    if (!studyId) return [];
    const patient = mapStudyRecordToPatient(record, studyId);
    return [{ study: mapStudyRecordToStudy(record, patient.id, studyId), patient }];
  });
};

const loadQueueItem = async ({ study, patient }: ListedStudy): Promise<QueueItem> => {
  const [series, report] = await Promise.all([
    resolveSeries(study.id),
    resolveReport(study, patient.id),
  ]);
  return {
    id: `queue-${study.id}`,
    patient,
    study: { ...study, series },
    report,
    priority: "normal" as const,
  };
};

/** `remaining` is null for the first page, which asks the PACS for its studies. */
const loadQueuePage = async (
  remaining: ListedStudy[] | null,
  wantedReportId?: string | null,
): Promise<QueuePage> => {
  if (import.meta.env.VITE_USE_MOCK_QUEUE === "true") {
    return { items: mockQueueItems, remaining: [] };
  }

  const studies = remaining ?? (await listStudies());
  const isOnPage = ({ study }: ListedStudy, index: number) =>
    index < QUEUE_PAGE_SIZE || reportIdOf(study) === wantedReportId;

  return {
    items: await Promise.all(studies.filter(isOnPage).map(loadQueueItem)),
    remaining: studies.filter((listed, index) => !isOnPage(listed, index)),
  };
};

/**
 * Never replace a report by an older copy of itself: a reload that started
 * before a save finishes after it, and would bring the previous text back.
 */
const keepNewerReports = (previous: unknown, loaded: unknown): unknown => {
  const known = new Map(
    ((previous as QueueData | undefined)?.pages ?? [])
      .flatMap((page) => page.items)
      .map(({ report }) => [report.id, report]),
  );
  const { pages, pageParams } = loaded as QueueData;
  const keepNewer = (item: QueueItem) => {
    const existing = known.get(item.report.id);
    const isOutdated =
      existing && Date.parse(existing.updatedAt) > Date.parse(item.report.updatedAt);
    return isOutdated ? { ...item, report: existing } : item;
  };
  return replaceEqualDeep(previous, {
    pages: pages.map((page) => ({ ...page, items: page.items.map(keepNewer) })),
    pageParams,
  });
};

/**
 * The worklist: the studies Orthanc knows about, newest first, each paired with
 * its report. The older ones follow with `loadMore`.
 *
 * Fetched through react-query so the queue is shared between the components
 * that read it, survives a remount from cache, and is refetched under the
 * `QueryClient` defaults (`src/App.tsx`) rather than only once per mount.
 * Invalidate `DICOM_WEB_QUEUE_QUERY_KEY` to force a reload.
 *
 * @param wantedReportId a report to load right away, however old its study is.
 */
export function useDicomWebQueue(wantedReportId?: string | null) {
  const {
    data,
    isLoading,
    isError,
    isFetchingNextPage,
    fetchNextPage,
    error: queryError,
  } = useInfiniteQuery({
    queryKey: [...DICOM_WEB_QUEUE_QUERY_KEY, wantedReportId ?? null],
    queryFn: ({ pageParam }) => loadQueuePage(pageParam, wantedReportId),
    initialPageParam: null as ListedStudy[] | null,
    getNextPageParam: ({ remaining }) => (remaining.length > 0 ? remaining : undefined),
    structuralSharing: keepNewerReports,
  });

  const queryClient = useQueryClient();
  const updateReport = useCallback(
    (report: Report) => {
      queryClient.setQueriesData<QueueData>(
        { queryKey: DICOM_WEB_QUEUE_QUERY_KEY },
        (current) =>
          current && {
            ...current,
            pages: current.pages.map((page) => ({
              ...page,
              items: page.items.map((item) =>
                item.report.id === report.id ? { ...item, report } : item,
              ),
            })),
          },
      );
    },
    [queryClient],
  );

  useEffect(() => {
    if (queryError) {
      logger.warn("Failed to load DICOM studies", queryError);
    }
  }, [queryError]);

  const items = useMemo(() => data?.pages.flatMap((page) => page.items) ?? EMPTY_QUEUE, [data]);

  return {
    items,
    /** How many more studies the PACS has. */
    remainingCount: data?.pages[data.pages.length - 1]?.remaining.length ?? 0,
    loadMore: useCallback(() => void fetchNextPage(), [fetchNextPage]),
    isLoadingMore: isFetchingNextPage,
    isLoading,
    error: isError ? i18n.t("errors:dicomweb.queueLoadFailed") : null,
    /** Put a saved report into the cached worklist, which is opened from again. */
    updateReport,
  };
}
