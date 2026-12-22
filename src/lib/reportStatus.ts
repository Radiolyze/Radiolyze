import type { ReportStatus } from "@/types/radiology";

/** Signed reports take no more edits, only addenda. */
export const isFinalStatus = (status?: ReportStatus): boolean =>
  status === "finalized" || status === "approved";
