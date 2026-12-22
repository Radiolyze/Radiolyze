import i18n from "@/i18n";
import { useCallback, useEffect } from "react";
import { replaceEqualDeep, useQuery, useQueryClient } from "@tanstack/react-query";
import type { QueueItem, Report, Series, Study } from "@/types/radiology";
import { orthancClient } from "@/services/orthancClient";
import { ApiError } from "@/services/apiClient";
import { reportClient } from "@/services/reportClient";
import { mapReportResponse } from "@/services/reportMapping";
import type { DicomJsonRecord } from "@/services/dicomWebMapping";
import {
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
    .filter((series): series is Series => Boolean(series));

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

const buildFallbackPatient = (studyId: string) => ({
  id: `patient-${studyId}`,
  name: "Unbekannt",
  dateOfBirth: "",
  gender: "O" as const,
  mrn: `MRN-${studyId.slice(0, 8)}`,
});

const buildFallbackStudy = (studyId: string, patientId: string): Study => ({
  id: studyId,
  patientId,
  accessionNumber: `ACC-${studyId.slice(0, 8)}`,
  modality: "CT",
  studyDate: new Date().toISOString().slice(0, 10),
  studyDescription: "Unbekannte Studie",
  referringPhysician: "Unbekannt",
  series: [],
});

const resolveReport = async (study: Study, patientId: string): Promise<Report> => {
  const reportId = `report-${study.id}`;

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

const loadQueueItems = async (): Promise<QueueItem[]> => {
  if (import.meta.env.VITE_USE_MOCK_QUEUE === "true") {
    return mockQueueItems;
  }

  const response = await orthancClient.listStudies();
  const records = Array.isArray(response)
    ? response
    : Array.isArray((response as { Studies?: unknown[] }).Studies)
      ? (response as { Studies: unknown[] }).Studies
      : [];

  const parsedStudies = records
    .map((record) => {
      if (typeof record === "string") {
        const patient = buildFallbackPatient(record);
        const study = buildFallbackStudy(record, patient.id);
        return { study, patient };
      }

      const dicomRecord = record as DicomJsonRecord;
      const studyId =
        (dicomRecord["0020000D"]?.Value?.[0] as string | undefined) ||
        (dicomRecord.StudyInstanceUID as string | undefined);

      if (!studyId) return null;

      const patient = mapStudyRecordToPatient(dicomRecord, studyId);
      const study = mapStudyRecordToStudy(dicomRecord, patient.id, studyId);
      return { study, patient };
    })
    .filter((item): item is { study: Study; patient: ReturnType<typeof mapStudyRecordToPatient> } =>
      Boolean(item),
    );

  return Promise.all(
    parsedStudies.map(async ({ study, patient }) => {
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
    }),
  );
};

/**
 * Never replace a report by an older copy of itself: a reload that started
 * before a save finishes after it, and would bring the previous text back.
 */
const keepNewerReports = (previous: unknown, loaded: unknown): unknown => {
  const known = new Map(
    ((previous as QueueItem[] | undefined) ?? []).map(({ report }) => [report.id, report]),
  );
  const items = (loaded as QueueItem[]).map((item) => {
    const existing = known.get(item.report.id);
    const isOutdated =
      existing && Date.parse(existing.updatedAt) > Date.parse(item.report.updatedAt);
    return isOutdated ? { ...item, report: existing } : item;
  });
  return replaceEqualDeep(previous, items);
};

/**
 * The worklist: every study Orthanc knows about, paired with its report.
 *
 * Fetched through react-query so the queue is shared between the components
 * that read it, survives a remount from cache, and is refetched under the
 * `QueryClient` defaults (`src/App.tsx`) rather than only once per mount.
 * Invalidate `DICOM_WEB_QUEUE_QUERY_KEY` to force a reload.
 */
export function useDicomWebQueue() {
  const {
    data,
    isLoading,
    isError,
    error: queryError,
  } = useQuery({
    queryKey: DICOM_WEB_QUEUE_QUERY_KEY,
    queryFn: loadQueueItems,
    structuralSharing: keepNewerReports,
  });

  const queryClient = useQueryClient();
  const updateReport = useCallback(
    (report: Report) => {
      queryClient.setQueryData<QueueItem[]>(DICOM_WEB_QUEUE_QUERY_KEY, (items) =>
        items?.map((item) => (item.report.id === report.id ? { ...item, report } : item)),
      );
    },
    [queryClient],
  );

  useEffect(() => {
    if (queryError) {
      logger.warn("Failed to load DICOM studies", queryError);
    }
  }, [queryError]);

  return {
    items: data ?? EMPTY_QUEUE,
    isLoading,
    error: isError ? i18n.t("errors:dicomweb.queueLoadFailed") : null,
    /** Put a saved report into the cached worklist, which is opened from again. */
    updateReport,
  };
}
