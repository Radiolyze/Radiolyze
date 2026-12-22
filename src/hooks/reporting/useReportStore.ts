import { useCallback, useRef, useState } from "react";
import type { Report } from "@/types/radiology";

export type ReportField = "findings" | "impression";
export type ReportTexts = Record<ReportField, string>;

/** Text on screen that the server does not have yet. */
interface ReportDraft {
  text: Partial<ReportTexts>;
  /** Version of the saved report the user started from; sent as `If-Match`. */
  baseVersion?: string;
}

interface StoreState {
  openId: string | null;
  reports: Record<string, Report>;
  drafts: Record<string, ReportDraft>;
}

const FIELDS: ReportField[] = ["findings", "impression"];

const savedTexts = (report: Report): ReportTexts => ({
  findings: report.findingsText,
  impression: report.impressionText,
});

const isNewer = (a: Report, b: Report) => Date.parse(a.updatedAt) > Date.parse(b.updatedAt);

/** Keep what only this tab knows about an AI job; the server does not send it back. */
const withLocalDetails = (incoming: Report, existing?: Report): Report =>
  existing
    ? {
        ...incoming,
        aiStatus: incoming.aiStatus ?? existing.aiStatus,
        inferenceStatus: incoming.inferenceStatus ?? existing.inferenceStatus,
        inferenceSummary: incoming.inferenceSummary ?? existing.inferenceSummary,
        isInferenceFromImages: incoming.isInferenceFromImages ?? existing.isInferenceFromImages,
        inferenceConfidence: incoming.inferenceConfidence ?? existing.inferenceConfidence,
        inferenceModelVersion: incoming.inferenceModelVersion ?? existing.inferenceModelVersion,
        inferenceJobId: incoming.inferenceJobId ?? existing.inferenceJobId,
        inferenceCompletedAt: incoming.inferenceCompletedAt ?? existing.inferenceCompletedAt,
        inferenceImageRefs: incoming.inferenceImageRefs ?? existing.inferenceImageRefs,
        inferenceEvidenceIndices:
          incoming.inferenceEvidenceIndices ?? existing.inferenceEvidenceIndices,
        inferenceFindings: incoming.inferenceFindings ?? existing.inferenceFindings,
        inferenceMetadata: incoming.inferenceMetadata ?? existing.inferenceMetadata,
      }
    : incoming;

/** Drop what the saved report already says; no draft at all once nothing is left. */
const prune = (draft: ReportDraft | undefined, report: Report): ReportDraft | undefined => {
  if (!draft) return undefined;
  const saved = savedTexts(report);
  const text: Partial<ReportTexts> = {};
  for (const field of FIELDS) {
    const value = draft.text[field];
    if (value !== undefined && value !== saved[field]) text[field] = value;
  }
  return Object.keys(text).length > 0 ? { ...draft, text } : undefined;
};

const withDraft = (
  drafts: StoreState["drafts"],
  id: string,
  draft: ReportDraft | undefined,
): StoreState["drafts"] => {
  const { [id]: _previous, ...rest } = drafts;
  return draft ? { ...rest, [id]: draft } : rest;
};

export interface ReportStore {
  /** The report on screen, as the server has it. */
  report: Report | null;
  /** The text on screen: the draft where there is one, the saved text otherwise. */
  texts: ReportTexts;
  unsaved: Partial<ReportTexts>;
  /** Someone else saved another text since the user started editing. */
  hasConflict: boolean;

  openReport: (report: Report) => void;
  /** Take over newer server copies of reports this tab already holds. */
  syncReports: (reports: Report[]) => void;
  updateReport: (id: string, update: (report: Report) => Report) => void;
  /** Take over the answer to a save; `sent` is the text that request carried. */
  acceptSaved: (report: Report, sent: Partial<ReportTexts>) => void;

  editText: (id: string, field: ReportField, next: string | ((text: string) => string)) => void;
  discardDraft: (id: string) => void;
  /** Keep the draft although the saved text changed: the next save replaces it. */
  keepDraft: (id: string) => void;

  getOpenId: () => string | null;
  getReport: (id: string) => Report | undefined;
  getTexts: (id: string) => ReportTexts;
  getDraft: (id: string) => ReportDraft | undefined;
}

/**
 * Every report this tab has opened, and what the user typed into each.
 *
 * Both are keyed by report id because their writers are asynchronous. A
 * dictation, an AI job or a save started on one patient can finish while the
 * next patient is on screen, and has to land in the report it was started for.
 *
 * The state is mirrored in a ref so that such a writer reads what is there when
 * it finishes, not what was there when it started.
 */
export function useReportStore(): ReportStore {
  const [state, setState] = useState<StoreState>({ openId: null, reports: {}, drafts: {} });
  const current = useRef(state);

  const commit = useCallback((update: (state: StoreState) => StoreState) => {
    const next = update(current.current);
    if (next === current.current) return;
    current.current = next;
    setState(next);
  }, []);

  const openReport = useCallback(
    (incoming: Report) =>
      commit((prev) => {
        const { id } = incoming;
        const existing = prev.reports[id];
        const report =
          existing && !isNewer(incoming, existing)
            ? existing
            : withLocalDetails(incoming, existing);
        return {
          openId: id,
          reports: { ...prev.reports, [id]: report },
          drafts: withDraft(prev.drafts, id, prune(prev.drafts[id], report)),
        };
      }),
    [commit],
  );

  const syncReports = useCallback(
    (incoming: Report[]) =>
      commit((prev) =>
        incoming.reduce((state, next) => {
          const existing = state.reports[next.id];
          if (!existing || !isNewer(next, existing)) return state;
          const report = withLocalDetails(next, existing);
          return {
            ...state,
            reports: { ...state.reports, [next.id]: report },
            drafts: withDraft(state.drafts, next.id, prune(state.drafts[next.id], report)),
          };
        }, prev),
      ),
    [commit],
  );

  const updateReport = useCallback(
    (id: string, update: (report: Report) => Report) =>
      commit((prev) => {
        const existing = prev.reports[id];
        if (!existing) return prev;
        return { ...prev, reports: { ...prev.reports, [id]: update(existing) } };
      }),
    [commit],
  );

  const acceptSaved = useCallback(
    (incoming: Report, sent: Partial<ReportTexts>) =>
      commit((prev) => {
        const { id } = incoming;
        const report = withLocalDetails(incoming, prev.reports[id]);
        // What was typed while the request ran is not saved yet.
        const text = { ...prev.drafts[id]?.text };
        const shown = textsOf(prev, id);
        for (const field of FIELDS) {
          if (sent[field] === undefined) continue;
          if (shown[field] === sent[field]) delete text[field];
          else text[field] = shown[field];
        }
        return {
          ...prev,
          reports: { ...prev.reports, [id]: report },
          drafts: withDraft(prev.drafts, id, prune({ text, baseVersion: report.version }, report)),
        };
      }),
    [commit],
  );

  const editText = useCallback<ReportStore["editText"]>(
    (id, field, next) =>
      commit((prev) => {
        const report = prev.reports[id];
        if (!report) return prev;
        const draft = prev.drafts[id] ?? { text: {}, baseVersion: report.version };
        const before = draft.text[field] ?? savedTexts(report)[field];
        const value = typeof next === "function" ? next(before) : next;
        return {
          ...prev,
          drafts: withDraft(
            prev.drafts,
            id,
            prune({ ...draft, text: { ...draft.text, [field]: value } }, report),
          ),
        };
      }),
    [commit],
  );

  const discardDraft = useCallback(
    (id: string) => commit((prev) => ({ ...prev, drafts: withDraft(prev.drafts, id, undefined) })),
    [commit],
  );

  const keepDraft = useCallback(
    (id: string) =>
      commit((prev) => {
        const draft = prev.drafts[id];
        if (!draft) return prev;
        const baseVersion = prev.reports[id]?.version;
        return { ...prev, drafts: withDraft(prev.drafts, id, { ...draft, baseVersion }) };
      }),
    [commit],
  );

  const getOpenId = useCallback(() => current.current.openId, []);
  const getReport = useCallback((id: string) => current.current.reports[id], []);
  const getDraft = useCallback((id: string) => current.current.drafts[id], []);
  const getTexts = useCallback((id: string) => textsOf(current.current, id), []);

  const report = state.openId ? state.reports[state.openId] : null;
  const draft = state.openId ? state.drafts[state.openId] : undefined;

  return {
    report,
    texts: state.openId ? textsOf(state, state.openId) : NO_TEXT,
    unsaved: draft?.text ?? NOTHING_UNSAVED,
    hasConflict: Boolean(draft && draft.baseVersion !== report?.version),
    openReport,
    syncReports,
    updateReport,
    acceptSaved,
    editText,
    discardDraft,
    keepDraft,
    getOpenId,
    getReport,
    getTexts,
    getDraft,
  };
}

const NO_TEXT: ReportTexts = { findings: "", impression: "" };
const NOTHING_UNSAVED: Partial<ReportTexts> = {};

function textsOf(state: StoreState, id: string): ReportTexts {
  const report = state.reports[id];
  return report ? { ...savedTexts(report), ...state.drafts[id]?.text } : NO_TEXT;
}
