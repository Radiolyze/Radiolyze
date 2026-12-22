import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { asrClient } from "@/services/asrClient";
import { FindingsPanel } from "../FindingsPanel";
import "@/i18n";

vi.mock("@/services/asrClient", () => ({ asrClient: { transcribeAudio: vi.fn() } }));
vi.mock("@/lib/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

const transcribeAudio = vi.mocked(asrClient.transcribeAudio);
const stopTrack = vi.fn();
const getUserMedia = vi.fn();

class FakeRecorder {
  state = "inactive";
  mimeType = "audio/webm";
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor(readonly stream: MediaStream) {}
  start() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["audio"]) });
    this.onstop?.();
  }
}

const stream = { getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream;

beforeEach(() => {
  vi.clearAllMocks();
  getUserMedia.mockResolvedValue(stream);
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  vi.stubGlobal("navigator", { ...navigator, mediaDevices: { getUserMedia } });
  transcribeAudio.mockResolvedValue({
    text: "Kein Pneumothorax.",
    confidence: 0.9,
    timestamp: "2026-03-14T10:00:00Z",
  });
});
afterEach(() => vi.unstubAllGlobals());

const setup = () => {
  const onDictated = vi.fn();
  const panel = (reportId: string, props = {}) => (
    <FindingsPanel
      reportId={reportId}
      findings="Befund"
      onFindingsChange={vi.fn()}
      onDictated={onDictated}
      {...props}
    />
  );
  const view = render(panel("report-a"));
  return {
    onDictated,
    open: (reportId: string, props = {}) => view.rerender(panel(reportId, props)),
  };
};

const mic = () => screen.getByRole("button", { name: /dictation|recording/i });

describe("FindingsPanel dictation", () => {
  it("ends when another report is opened and goes to the one it was started for", async () => {
    const { onDictated, open } = setup();
    await act(async () => fireEvent.click(mic()));
    expect(mic()).toHaveAccessibleName("Stop recording");

    open("report-b");

    await waitFor(() => expect(onDictated).toHaveBeenCalledTimes(1));
    expect(onDictated).toHaveBeenCalledWith(
      "report-a",
      expect.stringContaining("Kein Pneumothorax."),
    );
    expect(transcribeAudio).toHaveBeenCalledWith(expect.objectContaining({ reportId: "report-a" }));
    expect(stopTrack).toHaveBeenCalledTimes(1);
    expect(mic()).toHaveAccessibleName("Start dictation (Ctrl+M)");
  });

  it("goes to its own report when the switch happens during transcription", async () => {
    let answer!: (value: unknown) => void;
    transcribeAudio.mockReturnValue(new Promise((resolve) => (answer = resolve)) as never);
    const { onDictated, open } = setup();
    await act(async () => fireEvent.click(mic()));
    await act(async () => fireEvent.click(mic()));

    open("report-b");
    await act(async () => answer({ text: "Text", confidence: 1, timestamp: "" }));

    expect(onDictated).toHaveBeenCalledWith("report-a", expect.stringContaining("Text"));
  });

  it("does not leave the microphone on when stopped before access was granted", async () => {
    let grant!: (value: MediaStream) => void;
    getUserMedia.mockReturnValue(new Promise((resolve) => (grant = resolve)));
    const { open } = setup();
    await act(async () => fireEvent.click(mic()));

    open("report-b");
    await act(async () => grant(stream));

    await waitFor(() => expect(stopTrack).toHaveBeenCalledTimes(1));
  });

  it("cannot be started for a signed report", () => {
    const { open } = setup();
    open("report-a", { isReadOnly: true });

    expect(mic()).toBeDisabled();
    fireEvent.keyDown(window, { key: "m", ctrlKey: true });
    expect(getUserMedia).not.toHaveBeenCalled();
  });
});
