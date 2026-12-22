// Radiolyze Radiology Types

/**
 * How the model classified a finding. Mirrors `FindingCategory` in
 * `backend/app/ai_schemas.py` — a value added on one side without the other
 * fails the resource contract test in `src/i18n/__tests__/resources.test.ts`.
 */
export const FINDING_CATEGORY_VALUES = ["pathological", "anatomical", "other"] as const;

export type FindingCategory = (typeof FINDING_CATEGORY_VALUES)[number];

/**
 * A single AI-detected finding with a bounding box.
 * Coordinates are in MedGemma's normalized 0-1000 space:
 * box_2d = [y_min, x_min, y_max, x_max]
 */
export interface FindingBox {
  /** The image the model was shown. The box means nothing on any other. */
  image: Pick<ImageRef, "seriesId" | "instanceId" | "frameIndex">;
  box_2d: [number, number, number, number];
  label: string;
  confidence?: number;
  /**
   * Absent on findings stored before the backend published the field (#298),
   * and on a response where the model left it out. The overlay falls back to
   * matching on the label there.
   */
  category?: FindingCategory;
}

export interface Patient {
  id: string;
  name: string;
  dateOfBirth: string;
  gender: "M" | "F" | "O";
  mrn: string; // Medical Record Number
}

export interface Study {
  id: string;
  patientId: string;
  accessionNumber: string;
  modality: "CT" | "MR" | "CR" | "DX" | "US" | "NM" | "PT";
  studyDate: string;
  studyDescription: string;
  referringPhysician: string;
  series: Series[];
}

export interface Series {
  id: string;
  studyId: string;
  seriesNumber: number;
  seriesDescription: string;
  modality: string;
  frameCount: number;
  thumbnailUrl?: string;
}

export interface ImageRef {
  studyId: string;
  seriesId: string;
  instanceId: string;
  frameIndex: number;
  stackIndex: number;
  wadoUrl: string;
  inferenceUrl?: string;
  imageId?: string;
  studyDate?: string;
  timeDeltaDays?: number;
  seriesDescription?: string;
  seriesModality?: string;
  role?: "current" | "prior";
  pixelSpacing?: number[];
  sliceThickness?: number;
  spacingBetweenSlices?: number;
  imageOrientation?: number[];
  imagePosition?: number[];
  instanceNumber?: number;
}

/** A signed supplement to a finalized report, whose own text can no longer change. */
export interface ReportAddendum {
  id: string;
  text: string;
  authorName: string;
  createdAt: string;
}

export interface Report {
  id: string;
  /** Identifies the saved text; sent back as `If-Match` on save and sign-off. */
  version?: string;
  addenda?: ReportAddendum[];
  studyId: string;
  patientId: string;
  status: ReportStatus;
  findingsText: string;
  impressionText: string;
  createdAt: string;
  updatedAt: string;
  approvedAt?: string;
  approvedBy?: string;
  qaStatus: QAStatus;
  qaWarnings: string[];
  aiStatus?: AIStatus;
  inferenceStatus?: string;
  inferenceSummary?: string;
  /** The AI read the images, so its text can serve as findings. Known to this tab only. */
  isInferenceFromImages?: boolean;
  inferenceConfidence?: number;
  inferenceModelVersion?: string;
  inferenceJobId?: string;
  inferenceCompletedAt?: string;
  inferenceImageRefs?: ImageRef[];
  inferenceEvidenceIndices?: number[];
  inferenceFindings?: FindingBox[];
  inferenceMetadata?: Record<string, unknown>;
}

export type ReportStatus = "pending" | "in_progress" | "draft" | "approved" | "finalized";

export type QAStatus = "pending" | "checking" | "pass" | "warn" | "fail";

export type AIStatus = "idle" | "queued" | "processing" | "error";

export interface ASRResult {
  text: string;
  confidence: number;
  timestamp: string;
}

export interface AIImpressionResult {
  text: string;
  confidence: number;
  model: string;
  generatedAt: string;
}

export interface QACheckResult {
  status: QAStatus;
  checks: QACheck[];
  warnings: string[];
  errors: string[];
}

export interface QACheck {
  id: string;
  name: string;
  status: "pass" | "warn" | "fail";
  message?: string;
}

export interface ReportTemplate {
  id: string;
  name: string;
  modality: string;
  description: string;
  sections: string[];
  lastUpdated?: string;
}

export interface Guideline {
  id: string;
  title: string;
  category: string;
  summary: string;
  status: "pass" | "warn" | "info" | "critical";
  source?: string;
}

export interface AuditEvent {
  id?: string;
  eventType: string;
  actorId?: string;
  reportId?: string;
  studyId?: string;
  timestamp?: string;
  metadata?: Record<string, unknown>;
}

// Viewer types
export interface ViewerTool {
  id: string;
  name: string;
  icon: string;
  shortcut?: string;
  active?: boolean;
}

export interface WindowLevel {
  windowCenter: number;
  windowWidth: number;
  preset?: string;
}

// Queue types
export interface QueueItem {
  id: string;
  patient: Patient;
  study: Study;
  report: Report;
  priority: "normal" | "urgent" | "stat";
  assignedTo?: string;
}
