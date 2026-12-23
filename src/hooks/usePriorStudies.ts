import i18n from "@/i18n";
import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Series, Study } from "@/types/radiology";
import { orthancClient } from "@/services/orthancClient";
import type { DicomJsonRecord } from "@/services/dicomWebMapping";
import {
  compareStudyRecords,
  isImageSeries,
  mapSeriesRecordToSeries,
  mapStudyRecordToPatient,
  mapStudyRecordToStudy,
} from "@/services/dicomWebMapping";
import { logger } from "@/lib/logger";

export const priorStudiesQueryKey = (patientId: string | undefined, limit: number) =>
  ["priorStudies", patientId, limit] as const;

const resolveSeries = async (studyId: string): Promise<Series[]> => {
  const response = await orthancClient.listSeries(studyId);
  const rawSeries = Array.isArray(response)
    ? response
    : Array.isArray((response as { Series?: unknown[] }).Series)
      ? (response as { Series: unknown[] }).Series
      : [];

  return rawSeries
    .map((entry) => mapSeriesRecordToSeries(entry as DicomJsonRecord, studyId))
    .filter((series): series is Series => series !== null && isImageSeries(series));
};

const loadPriorStudies = async (patientId: string, limit: number): Promise<Study[]> => {
  const response = await orthancClient.listStudies({ patientId });
  const records = Array.isArray(response) ? (response as DicomJsonRecord[]) : [];

  // Sorted before the cut, so that the newest are the ones that are kept.
  const studies = [...records].sort(compareStudyRecords).flatMap((record) => {
    const studyId = record["0020000D"]?.Value?.[0] as string | undefined;
    if (!studyId) return [];
    const patient = mapStudyRecordToPatient(record, studyId);
    return patient.id === patientId ? [mapStudyRecordToStudy(record, patient.id, studyId)] : [];
  });

  return Promise.all(
    studies
      .slice(0, limit)
      .map(async (study) => ({ ...study, series: await resolveSeries(study.id) })),
  );
};

interface PriorStudiesState {
  priorStudies: Study[];
  isLoading: boolean;
  error: string | null;
}

/**
 * The patient's other studies, newest first, minus the one on screen.
 *
 * The request is keyed on the patient alone: moving between studies of the
 * same patient — the common case when reading priors — re-filters the cached
 * list instead of re-querying Orthanc and re-resolving every series.
 */
export function usePriorStudies(
  patientId?: string,
  currentStudyId?: string,
  limit = 12,
): PriorStudiesState {
  const {
    data,
    isLoading,
    isError,
    error: queryError,
  } = useQuery({
    queryKey: priorStudiesQueryKey(patientId, limit),
    queryFn: () => loadPriorStudies(patientId as string, limit),
    enabled: Boolean(patientId),
  });

  useEffect(() => {
    if (queryError) {
      logger.warn("Failed to load prior studies", queryError);
    }
  }, [queryError]);

  const priorStudies = useMemo(
    () => (data ?? []).filter((study) => study.id !== currentStudyId),
    [data, currentStudyId],
  );

  return {
    priorStudies,
    isLoading,
    error: isError ? i18n.t("errors:dicomweb.priorsLoadFailed") : null,
  };
}
