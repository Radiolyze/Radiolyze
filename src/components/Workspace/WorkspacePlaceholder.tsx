import type { Patient, QueueItem, Report, Series, Study } from "@/types/radiology";
import { LeftSidebar } from "@/components/Sidebar/LeftSidebar";
import { ComparisonViewer } from "@/components/Viewer/ComparisonViewer";
import { RightPanel } from "@/components/RightPanel/RightPanel";
import { ReportWorkspaceView } from "@/pages/ReportWorkspaceView";

// Shown for the split second before the first query resolves. The dash is
// deliberately language-neutral: this object is built once at module load, so a
// translated string here would freeze whichever language was active then.
const placeholderPatient: Patient = {
  id: "unknown",
  name: "—",
  dateOfBirth: "",
  gender: "O",
  mrn: "-",
};

const placeholderReport: Report = {
  id: "placeholder",
  studyId: "placeholder",
  patientId: "placeholder",
  status: "pending",
  findingsText: "",
  impressionText: "",
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  qaStatus: "pending",
  qaWarnings: [],
};

const buildPlaceholderStudy = (isLoading: boolean): Study => ({
  id: "unknown",
  patientId: "unknown",
  accessionNumber: "-",
  modality: "CT",
  studyDate: "",
  studyDescription: isLoading ? "Lade Studien..." : "Keine Studien",
  referringPhysician: "-",
  series: [],
});

/** Every control is disabled, but the panel still wants its handlers. */
const nothing = async () => {};

interface WorkspacePlaceholderProps {
  queueItems: QueueItem[];
  isQueueLoading: boolean;
  wsConnected: boolean;
  onSelectQueueItem: (item: QueueItem) => void;
  onSelectSeries: (series: Series) => void;
}

/**
 * The workspace before a report is open — while the worklist loads, or when it
 * came back empty.
 *
 * The full layout is rendered rather than a spinner so the frame does not jump
 * when the first study arrives, and so the sidebar stays usable: the worklist
 * may well have items even though none is selected yet. The report panel is
 * read-only meanwhile: there is no report yet that a text could belong to.
 */
export function WorkspacePlaceholder({
  queueItems,
  isQueueLoading,
  wsConnected,
  onSelectQueueItem,
  onSelectSeries,
}: WorkspacePlaceholderProps) {
  return (
    <ReportWorkspaceView
      leftSidebar={
        <LeftSidebar
          patient={placeholderPatient}
          study={buildPlaceholderStudy(isQueueLoading)}
          queueItems={queueItems}
          selectedQueueItemId={null}
          selectedSeriesId={null}
          onSelectQueueItem={onSelectQueueItem}
          onSelectSeries={onSelectSeries}
          priorStudies={[]}
          wsConnected={wsConnected}
        />
      }
      viewer={<ComparisonViewer currentSeries={null} />}
      rightPanel={
        <RightPanel
          report={placeholderReport}
          isReadOnly
          findings=""
          impression=""
          qaChecks={[]}
          isGeneratingImpression={false}
          onFindingsChange={nothing}
          onImpressionChange={nothing}
          onGenerateImpression={nothing}
          onAnalyzeImages={nothing}
          onApprove={nothing}
          onExportSr={nothing}
        />
      }
    />
  );
}
