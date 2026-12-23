import i18n from "@/i18n";
import { useEffect, useMemo, useState } from "react";
import { orthancClient } from "@/services/orthancClient";
import type { DicomJsonRecord } from "@/services/dicomWebMapping";
import { mapStudyRecordToPatient, mapStudyRecordToStudy } from "@/services/dicomWebMapping";
import { logger } from "@/lib/logger";

export interface StudyLookupEntry {
  studyId: string;
  patientId: string;
  patientName: string;
  mrn: string;
  accessionNumber: string;
  modality: string;
  studyDescription: string;
  studyDate: string;
  referringPhysician: string;
}

const resolveStudyId = (record: DicomJsonRecord) =>
  record["0020000D"]?.Value?.[0] as string | undefined;

/** What the PACS knows about these studies; `null` for one it does not have. */
export function useStudyLookup(studyIds: string[]) {
  const [studyMap, setStudyMap] = useState<Record<string, StudyLookupEntry | null>>({});
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const uniqueIds = useMemo(() => Array.from(new Set(studyIds.filter(Boolean))), [studyIds]);

  useEffect(() => {
    let isActive = true;
    const missingIds = uniqueIds.filter((id) => studyMap[id] === undefined);

    if (missingIds.length === 0) {
      return;
    }

    const loadStudies = async () => {
      setIsLoading(true);
      setError(null);

      try {
        const results = await Promise.all(
          missingIds.map(async (studyId) => {
            const response = await orthancClient.listStudies({ studyId });
            const records = Array.isArray(response)
              ? response
              : Array.isArray((response as { Studies?: unknown[] }).Studies)
                ? (response as { Studies: unknown[] }).Studies
                : [];
            // Never another study's patient, even if the server ignores the filter.
            const record = (records as DicomJsonRecord[]).find(
              (candidate) => resolveStudyId(candidate) === studyId,
            );
            if (!record) return { id: studyId, entry: null };

            const patient = mapStudyRecordToPatient(record, studyId);
            const study = mapStudyRecordToStudy(record, patient.id, studyId);

            return {
              id: studyId,
              entry: {
                studyId: study.id,
                patientId: patient.id,
                patientName: patient.name,
                mrn: patient.mrn,
                accessionNumber: study.accessionNumber,
                modality: study.modality,
                studyDescription: study.studyDescription,
                studyDate: study.studyDate,
                referringPhysician: study.referringPhysician,
              },
            };
          }),
        );

        if (!isActive) return;

        setStudyMap((prev) => {
          const next = { ...prev };
          results.forEach(({ id, entry }) => {
            next[id] = entry;
          });
          return next;
        });
      } catch (err) {
        logger.warn("Failed to load study lookup", err);
        if (isActive) {
          setError(i18n.t("errors:dicomweb.studyLoadFailed"));
        }
      } finally {
        if (isActive) {
          setIsLoading(false);
        }
      }
    };

    loadStudies();

    return () => {
      isActive = false;
    };
  }, [studyMap, uniqueIds]);

  return { studyMap, isLoading, error };
}
