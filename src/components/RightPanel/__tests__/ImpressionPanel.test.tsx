import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ImpressionPanel } from "../ImpressionPanel";
import "@/i18n";
import { AUTH_USER_KEY } from "@/lib/authStorage";

type PanelProps = Parameters<typeof ImpressionPanel>[0];

const panelProps: PanelProps = {
  impression: "Kein Anhalt für ein Infiltrat.",
  findings: "Befund",
  qaStatus: "pass",
  qaWarnings: [],
  onImpressionChange: vi.fn(),
  onGenerateImpression: vi.fn().mockResolvedValue(undefined),
  onApprove: vi.fn(),
};

function renderPanel(props: Partial<PanelProps> = {}) {
  return render(<ImpressionPanel {...panelProps} {...props} />);
}

/** The approve button is the trigger of the ApprovalDialog. */
function approveButton() {
  return screen.getByRole("button", { name: /approve & finalize|already approved/i });
}

beforeEach(() => {
  localStorage.clear();
});

describe("ImpressionPanel mock results", () => {
  it.each([
    ["the model name", { inferenceModelVersion: "mock-medgemma-0.1" }],
    [
      "the provider",
      { inferenceModelVersion: "medgemma-radiology", inferenceMetadata: { provider: "mock" } },
    ],
  ])("warns that the text is invented, going by %s", (_label, props) => {
    renderPanel({ inferenceStatus: "finished", inferenceSummary: "Rundherd rechts.", ...props });

    expect(screen.getByRole("alert")).toHaveTextContent("Demo text, not an AI result");
  });

  it("does not warn about a real model's result", () => {
    renderPanel({
      inferenceStatus: "finished",
      inferenceSummary: "Rundherd rechts.",
      inferenceModelVersion: "medgemma-radiology",
      inferenceMetadata: { provider: "vllm" },
    });

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("ImpressionPanel approval gating", () => {
  it("allows approval for a draft report that passed QA", () => {
    renderPanel({ reportStatus: "draft" });

    expect(approveButton()).toBeEnabled();
    expect(screen.queryByTestId("impression-finalized-notice")).not.toBeInTheDocument();
  });

  it("disables approval once the report is finalized", () => {
    renderPanel({ reportStatus: "finalized" });

    expect(approveButton()).toBeDisabled();
  });

  it("names the approver and the approval time on a finalized report", () => {
    renderPanel({
      reportStatus: "finalized",
      approvedBy: "Dr. Meier",
      approvedAt: "2026-09-03T08:30:00Z",
    });

    const notice = screen.getByTestId("impression-finalized-notice");
    expect(notice).toHaveTextContent("Dr. Meier");
    expect(notice).toHaveTextContent("2026");
  });

  it("still shows the finalized state without approval metadata", () => {
    renderPanel({ reportStatus: "finalized" });

    expect(screen.getByTestId("impression-finalized-notice")).toHaveTextContent(
      "Report is approved",
    );
  });

  it("keeps approval disabled when QA failed", () => {
    renderPanel({ reportStatus: "draft", qaStatus: "fail" });

    expect(approveButton()).toBeDisabled();
  });

  it("keeps approval disabled without an impression", () => {
    renderPanel({ reportStatus: "draft", impression: "" });

    expect(approveButton()).toBeDisabled();
  });

  it("keeps approval disabled without findings", () => {
    renderPanel({ reportStatus: "draft", findings: " " });

    expect(approveButton()).toBeDisabled();
  });
});

describe("ImpressionPanel signing", () => {
  const confirmButton = () =>
    within(screen.getByRole("alertdialog")).getByRole("button", { name: /approve & finalize/i });

  it("signs as whoever is logged in, without asking for a name", () => {
    localStorage.setItem(AUTH_USER_KEY, JSON.stringify({ id: "1", username: "dr.meier" }));
    const onApprove = vi.fn();
    renderPanel({ reportStatus: "draft", onApprove });

    fireEvent.click(approveButton());

    expect(screen.getByRole("alertdialog")).toHaveTextContent("You are signing as dr.meier.");
    expect(screen.queryByLabelText("Signature")).not.toBeInTheDocument();
    fireEvent.click(confirmButton());
    expect(onApprove).toHaveBeenCalledWith("dr.meier");
  });

  it("shows whose report and which text is about to be signed", () => {
    renderPanel({ reportStatus: "draft", reportSubject: "Doe, Jane · PAT-1", findings: "Klar." });

    fireEvent.click(approveButton());

    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent("Doe, Jane · PAT-1");
    expect(dialog).toHaveTextContent("Klar.");
    expect(dialog).toHaveTextContent("Kein Anhalt für ein Infiltrat.");
  });

  it("asks for a name where there is no login", () => {
    const onApprove = vi.fn();
    renderPanel({ reportStatus: "draft", onApprove });

    fireEvent.click(approveButton());
    expect(confirmButton()).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Signature"), { target: { value: " Dr. Meier " } });
    fireEvent.click(confirmButton());

    expect(onApprove).toHaveBeenCalledWith("Dr. Meier");
  });

  it("opens the dialog on Ctrl+Enter instead of signing", () => {
    const onApprove = vi.fn();
    renderPanel({ reportStatus: "draft", onApprove });

    fireEvent.keyDown(window, { key: "Enter", ctrlKey: true });

    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(onApprove).not.toHaveBeenCalled();
  });

  it("does not carry an open dialog over to the next report", () => {
    const { rerender } = renderPanel({ reportStatus: "draft", reportId: "a" });
    fireEvent.click(approveButton());
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();

    rerender(<ImpressionPanel {...panelProps} reportStatus="draft" reportId="b" />);

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});

describe("ImpressionPanel editing", () => {
  it("closes the editor only once the text is saved", async () => {
    const onSave = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    renderPanel({ onSave });
    const save = () => fireEvent.click(screen.getAllByRole("button", { name: "Save" })[0]);

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    save();
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("textbox", { name: "Impression" })).toBeInTheDocument();

    save();
    await waitFor(() =>
      expect(screen.queryByRole("textbox", { name: "Impression" })).not.toBeInTheDocument(),
    );
  });

  it("offers no way to change a signed report", () => {
    renderPanel({
      reportStatus: "finalized",
      hasUnsavedChanges: true,
      inferenceSummary: "Rundherd rechts.",
      inferenceModelVersion: "medgemma",
    });

    for (const name of ["Edit", "Save", "Regenerate"]) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
    }
    expect(screen.queryByRole("button", { name: "Insert into impression" })).toBeNull();
  });

  it("offers to add the AI text or to replace what is written with it", () => {
    const onTakeSuggestion = vi.fn();
    renderPanel({
      impression: "Von Hand.",
      inferenceSummary: "Rundherd rechts.",
      inferenceModelVersion: "medgemma",
      onTakeSuggestion,
    });

    fireEvent.click(screen.getByRole("button", { name: "Insert into impression" }));
    fireEvent.click(screen.getByRole("button", { name: "Replace impression" }));

    expect(onTakeSuggestion.mock.calls).toEqual([
      ["impression", "append"],
      ["impression", "replace"],
    ]);
    // This text was written from the findings, it is none itself.
    expect(screen.queryByRole("button", { name: /findings/i })).toBeNull();
  });

  it("offers a reading of the images for the findings too", () => {
    const onTakeSuggestion = vi.fn();
    renderPanel({
      impression: "Rundherd rechts.",
      findings: "Von Hand.",
      inferenceSummary: "Rundherd rechts.",
      isInferenceFromImages: true,
      onTakeSuggestion,
    });

    fireEvent.click(screen.getByRole("button", { name: "Replace findings" }));

    expect(onTakeSuggestion).toHaveBeenCalledWith("findings", "replace");
    expect(screen.queryByRole("button", { name: /(into|replace) impression/i })).toBeNull();
  });

  it("only offers to insert where there is nothing to replace", () => {
    renderPanel({ impression: "", inferenceSummary: "Rundherd rechts." });

    expect(screen.getByRole("button", { name: "Insert into impression" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Replace impression" })).toBeNull();
  });

  it("does not offer demo text for the report", () => {
    renderPanel({ inferenceSummary: "Rundherd rechts.", inferenceModelVersion: "mock-medgemma" });

    expect(screen.queryByRole("button", { name: "Insert into impression" })).toBeNull();
  });
});

describe("ImpressionPanel generation", () => {
  it("never starts by itself", () => {
    vi.useFakeTimers();
    try {
      const onGenerateImpression = vi.fn().mockResolvedValue(undefined);
      renderPanel({ impression: "", findings: "Befund ".repeat(20), onGenerateImpression });

      act(() => vi.advanceTimersByTime(60_000));
      expect(onGenerateImpression).not.toHaveBeenCalled();
      expect(screen.getByText(/No impression yet/)).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Generate" }));
      expect(onGenerateImpression).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
