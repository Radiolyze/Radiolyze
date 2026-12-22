import { describe, it, expect } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { Report } from "@/types/radiology";
import { useReportStore } from "../useReportStore";

const report = (overrides: Partial<Report> = {}): Report => ({
  id: "a",
  version: "v1",
  studyId: "study-1",
  patientId: "pat-1",
  status: "draft",
  findingsText: "Befund",
  impressionText: "Beurteilung",
  createdAt: "2026-03-14T10:00:00+00:00",
  updatedAt: "2026-03-14T10:00:00+00:00",
  qaStatus: "pending",
  qaWarnings: [],
  ...overrides,
});

const later = "2026-03-14T10:05:00+00:00";

const setup = (initial = report()) => {
  const { result } = renderHook(() => useReportStore());
  act(() => result.current.openReport(initial));
  return result;
};

describe("useReportStore — drafts", () => {
  it("shows the saved text until something is typed", () => {
    const store = setup();
    expect(store.current.texts).toEqual({ findings: "Befund", impression: "Beurteilung" });
    expect(store.current.unsaved).toEqual({});
  });

  it("keeps each report's unsaved text apart, and brings it back", () => {
    const store = setup();
    act(() => store.current.editText("a", "findings", "Befund A, ergänzt"));

    act(() => store.current.openReport(report({ id: "b", findingsText: "Befund B" })));
    expect(store.current.texts.findings).toBe("Befund B");
    expect(store.current.unsaved).toEqual({});

    act(() => store.current.openReport(report()));
    expect(store.current.texts.findings).toBe("Befund A, ergänzt");
  });

  it("writes to a report that is no longer on screen", () => {
    const store = setup();
    act(() => store.current.openReport(report({ id: "b" })));
    act(() => store.current.editText("a", "findings", (text) => `${text}\nDiktat`));

    expect(store.current.texts.findings).toBe("Befund");
    expect(store.current.getTexts("a").findings).toBe("Befund\nDiktat");
  });

  it("has nothing unsaved once the text is back to what is saved", () => {
    const store = setup();
    act(() => store.current.editText("a", "findings", "x"));
    act(() => store.current.editText("a", "findings", "Befund"));

    expect(store.current.unsaved).toEqual({});
  });

  it("ignores text for a report it does not know", () => {
    const store = setup();
    act(() => store.current.editText("unknown", "findings", "x"));

    expect(store.current.getTexts("unknown").findings).toBe("");
  });
});

describe("useReportStore — server copies", () => {
  it("does not go back to an older copy when a report is reopened", () => {
    const store = setup();
    act(() => store.current.editText("a", "findings", "Neu"));
    act(() =>
      store.current.acceptSaved(report({ findingsText: "Neu", updatedAt: later }), {
        findings: "Neu",
      }),
    );

    act(() => store.current.openReport(report()));

    expect(store.current.texts.findings).toBe("Neu");
  });

  it("follows the server in the field that was not edited", () => {
    const store = setup();
    act(() => store.current.editText("a", "findings", "Mein Text"));
    act(() =>
      store.current.syncReports([
        report({ version: "v2", impressionText: "Von anderswo", updatedAt: later }),
      ]),
    );

    expect(store.current.texts).toEqual({ findings: "Mein Text", impression: "Von anderswo" });
  });

  it("reports a conflict when the saved text moved on under a draft", () => {
    const store = setup();
    act(() => store.current.editText("a", "findings", "Mein Text"));
    expect(store.current.hasConflict).toBe(false);

    act(() =>
      store.current.syncReports([report({ version: "v2", findingsText: "X", updatedAt: later })]),
    );
    expect(store.current.hasConflict).toBe(true);
    expect(store.current.getDraft("a")?.baseVersion).toBe("v1");

    act(() => store.current.keepDraft("a"));
    expect(store.current.hasConflict).toBe(false);
    expect(store.current.getDraft("a")).toEqual({
      text: { findings: "Mein Text" },
      baseVersion: "v2",
    });

    act(() => store.current.discardDraft("a"));
    expect(store.current.texts.findings).toBe("X");
  });

  it("does not add reports to those that were opened", () => {
    const store = setup();
    act(() => store.current.syncReports([report({ id: "b" })]));
    expect(store.current.getReport("b")).toBeUndefined();
  });

  it("keeps what is known about the AI job, which a save does not return", () => {
    const store = setup(report({ inferenceEvidenceIndices: [1], inferenceSummary: "KI" }));
    act(() => store.current.acceptSaved(report({ updatedAt: later }), {}));

    expect(store.current.report).toMatchObject({
      inferenceEvidenceIndices: [1],
      inferenceSummary: "KI",
    });
  });
});

describe("useReportStore — what is typed while a save runs", () => {
  const saved = report({ version: "v2", findingsText: "Gesendet", updatedAt: later });

  it("stays unsaved, based on the version just saved", () => {
    const store = setup();
    act(() => store.current.editText("a", "findings", "Gesendet"));
    act(() => store.current.editText("a", "findings", "Gesendet und mehr"));
    act(() => store.current.acceptSaved(saved, { findings: "Gesendet" }));

    expect(store.current.unsaved).toEqual({ findings: "Gesendet und mehr" });
    expect(store.current.hasConflict).toBe(false);
  });

  it("includes going back to the previous text", () => {
    const store = setup();
    act(() => store.current.editText("a", "findings", "Gesendet"));
    act(() => store.current.editText("a", "findings", "Befund"));
    act(() => store.current.acceptSaved(saved, { findings: "Gesendet" }));

    expect(store.current.texts.findings).toBe("Befund");
    expect(store.current.unsaved).toEqual({ findings: "Befund" });
  });
});
