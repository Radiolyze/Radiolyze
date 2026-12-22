import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import "@/i18n";
import { AUTH_USER_KEY } from "@/lib/authStorage";
import { toast } from "sonner";
import { ApiError } from "@/services/apiClient";
import { reportClient, type ReportResponsePayload } from "@/services/reportClient";
import Batch from "../Batch";

vi.mock("@/services/reportClient", () => ({
  reportClient: { listReports: vi.fn(), finalizeReport: vi.fn() },
}));
vi.mock("@/hooks/useStudyLookup", () => ({
  useStudyLookup: () => ({ studyMap: {}, isLoading: false, error: null }),
}));
vi.mock("@/hooks/useWebSocket", () => ({ useWebSocket: () => ({ isConnected: true }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const listReports = vi.mocked(reportClient.listReports);
const finalizeReport = vi.mocked(reportClient.finalizeReport);

const payload = (id: string, viewed: string | null): ReportResponsePayload => ({
  id,
  version: "v2",
  viewed_version: viewed,
  study_id: `study-${id}`,
  patient_id: `MRN-${id}`,
  status: "draft",
  findings_text: "Befund",
  impression_text: "Beurteilung",
  created_at: "2026-07-01T12:00:00+00:00",
  updated_at: "2026-07-01T12:10:00+00:00",
  qa_status: "pass",
  qa_warnings: [],
});

const renderBatch = async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <Batch />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findByText("MRN-opened");
  fireEvent.click(screen.getAllByRole("checkbox")[0]);
};

const openDialog = () => {
  fireEvent.click(screen.getByRole("button", { name: /^Approve/ }));
  return within(screen.getByRole("alertdialog"));
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.setItem(AUTH_USER_KEY, JSON.stringify({ id: "u-1", username: "dr.doe" }));
  listReports.mockResolvedValue([
    payload("opened", "v2"),
    payload("changed", "v1"),
    payload("unseen", null),
  ]);
  finalizeReport.mockImplementation(async (id) => ({ ...payload(id, "v2"), status: "finalized" }));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("Batch — approving several reports", () => {
  it("signs only reports the user has opened in their current version", async () => {
    await renderBatch();
    expect(screen.getAllByText("Not opened yet")).toHaveLength(2);

    const dialog = openDialog();
    expect(dialog.getByText(/2 reports are left out/)).toBeInTheDocument();
    expect(dialog.getByText("You are signing as dr.doe.")).toBeInTheDocument();
    expect(dialog.getAllByRole("listitem")).toHaveLength(1);
    fireEvent.click(dialog.getByRole("button", { name: "Approve" }));

    await waitFor(() => expect(finalizeReport).toHaveBeenCalledTimes(1));
    expect(finalizeReport).toHaveBeenCalledWith("opened", "dr.doe", "v2");
    await waitFor(() => expect(screen.getAllByText("Finalized").length).toBeGreaterThan(0));
  });

  it("says why the backend refused to sign one", async () => {
    finalizeReport.mockRejectedValue(new ApiError("critical finding", 422));
    await renderBatch();
    const dialog = openDialog();
    fireEvent.click(dialog.getByRole("button", { name: /^Approve/ }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/^1 report was not signed/)),
    );
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("does not sign what a filter hides, because the dialog does not show it either", async () => {
    listReports.mockResolvedValue([payload("opened", "v2"), payload("hidden", "v2")]);
    await renderBatch();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "MRN-opened" } });

    fireEvent.click(openDialog().getByRole("button", { name: "Approve" }));

    await waitFor(() => expect(finalizeReport).toHaveBeenCalled());
    expect(finalizeReport.mock.calls.map(([id]) => id)).toEqual(["opened"]);
  });

  it("asks for a name where nobody logs in, and requires no opening there", async () => {
    localStorage.clear();
    await renderBatch();
    expect(screen.queryByText("Not opened yet")).not.toBeInTheDocument();

    const dialog = openDialog();
    expect(dialog.getByRole("button", { name: "Approve" })).toBeDisabled();
    fireEvent.change(dialog.getByRole("textbox"), { target: { value: "Dr. Dev" } });
    fireEvent.click(dialog.getByRole("button", { name: "Approve" }));

    await waitFor(() => expect(finalizeReport).toHaveBeenCalledTimes(3));
    expect(finalizeReport.mock.calls[0][1]).toBe("Dr. Dev");
  });

  it("links to the report", async () => {
    await renderBatch();
    expect(screen.getAllByRole("link", { name: "Open" })[0]).toHaveAttribute(
      "href",
      "/?report=opened",
    );
  });
});
