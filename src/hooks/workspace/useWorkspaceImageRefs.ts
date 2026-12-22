import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ImageRef } from "@/types/radiology";
import { reportClient } from "@/services/reportClient";
import { computeDeltaDays } from "@/lib/studyDates";
import { logger } from "@/lib/logger";

export interface EvidenceSelection {
  seriesId: string;
  stackIndex: number;
}

interface UseWorkspaceImageRefsOptions {
  /** Study on screen; images of any other study are not current ones. */
  studyId?: string;
  /** Study date of the study on screen, used to date its own images. */
  currentStudyDate?: string;
  /** Series id → study date, for dating prior images. */
  priorStudyDateBySeries: Map<string, string>;
  /** Report the comparison is recorded against, if one is open. */
  reportId?: string;
}

export interface UseWorkspaceImageRefsResult {
  imageRefs: ImageRef[];
  priorImageRefs: ImageRef[];
  evidenceSelection: EvidenceSelection | null;
  setImageRefs: (refs: ImageRef[]) => void;
  setPriorImageRefs: (refs: ImageRef[]) => void;
  selectEvidence: (ref: ImageRef) => void;
}

/**
 * The images the viewer currently has loaded, on their way to inference.
 *
 * The viewer reports plain refs; what inference needs is refs that know which
 * study they came from, whether they are current or prior, and how far apart
 * the two studies are. That is derived here, so every consumer downstream sees
 * complete refs.
 *
 * Images are dropped unless they belong to the study on screen or one of the
 * patient's priors. After a switch the viewer still has the previous patient's
 * images until the new ones are loaded, and those must not reach a job for the
 * report that is open now.
 *
 * Choosing a prior also records the comparison on the report. That write is
 * guarded by the last-persisted key because the viewer re-emits its refs on
 * every load, and only a genuine change of prior is a new comparison.
 */
export function useWorkspaceImageRefs({
  studyId,
  currentStudyDate,
  priorStudyDateBySeries,
  reportId,
}: UseWorkspaceImageRefsOptions): UseWorkspaceImageRefsResult {
  const [loadedRefs, setImageRefs] = useState<ImageRef[]>([]);
  const [loadedPriorRefs, setPriorImageRefs] = useState<ImageRef[]>([]);
  const [evidence, setEvidence] = useState<(EvidenceSelection & { reportId?: string }) | null>(
    null,
  );
  const lastPersistedComparisonKey = useRef<string | null>(null);

  const imageRefs = useMemo(
    () =>
      loadedRefs
        .filter((ref) => ref.studyId === studyId)
        .map((ref) => ({
          ...ref,
          studyDate: ref.studyDate ?? currentStudyDate,
          role: ref.role ?? ("current" as const),
          timeDeltaDays: currentStudyDate ? 0 : ref.timeDeltaDays,
        })),
    [loadedRefs, studyId, currentStudyDate],
  );

  const priorImageRefs = useMemo(
    () =>
      loadedPriorRefs
        .filter((ref) => priorStudyDateBySeries.has(ref.seriesId))
        .map((ref) => {
          const studyDate = ref.studyDate ?? priorStudyDateBySeries.get(ref.seriesId);
          return {
            ...ref,
            studyDate,
            role: ref.role ?? ("prior" as const),
            timeDeltaDays: computeDeltaDays(currentStudyDate, studyDate),
          };
        }),
    [loadedPriorRefs, priorStudyDateBySeries, currentStudyDate],
  );

  useEffect(() => {
    const primary = priorImageRefs[0];
    if (!reportId || !primary?.studyId) return;
    const key = `${reportId}:${primary.studyId}`;
    if (lastPersistedComparisonKey.current === key) return;
    lastPersistedComparisonKey.current = key;
    reportClient
      .createComparison(reportId, {
        priorStudyUid: primary.studyId,
        priorSeriesUid: primary.seriesId,
        timeDeltaDays: primary.timeDeltaDays,
      })
      .catch((error) => {
        logger.error("Failed to persist report comparison", error);
      });
  }, [priorImageRefs, reportId]);

  const selectEvidence = useCallback(
    (ref: ImageRef) => {
      setEvidence({ seriesId: ref.seriesId, stackIndex: ref.stackIndex, reportId });
    },
    [reportId],
  );

  const evidenceSelection = useMemo(
    () =>
      evidence && evidence.reportId === reportId
        ? { seriesId: evidence.seriesId, stackIndex: evidence.stackIndex }
        : null,
    [evidence, reportId],
  );

  return {
    imageRefs,
    priorImageRefs,
    evidenceSelection,
    setImageRefs,
    setPriorImageRefs,
    selectEvidence,
  };
}
