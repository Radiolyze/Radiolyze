import { describe, it, expect, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import i18n from "@/i18n";
import { AIFindingsOverlay } from "@/components/Viewer/AIFindingsOverlay";
import type { ImagePlacement } from "@/hooks/useImagePlacement";
import type { FindingBox } from "@/types/radiology";

// The stroke each category paints its box with (AIFindingsOverlay's
// CATEGORY_COLORS). Asserting on the colour rather than on a class name is
// deliberate: the colour *is* the classification the radiologist reads.
const PATHOLOGICAL_STROKE = "rgba(239, 68, 68, 0.95)";
const ANATOMICAL_STROKE = "rgba(6, 182, 212, 0.90)";
const OTHER_STROKE = "rgba(245, 158, 11, 0.90)";

const box = (overrides: Partial<FindingBox>): FindingBox => ({
  image: { seriesId: "s", instanceId: "i", frameIndex: 1 },
  box_2d: [100, 100, 300, 300],
  label: "Finding",
  ...overrides,
});

const placement: ImagePlacement = {
  imageId: "wadors:1",
  topLeft: [0, 0],
  topRight: [1000, 0],
  bottomLeft: [0, 1000],
};

/** The stroke of the box rect (the first rect in each finding group). */
const strokesOf = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("svg > g")).map((group) =>
    group.querySelector("rect")?.getAttribute("stroke"),
  );

describe("AIFindingsOverlay", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
  });

  it("colours each box by the category the model supplied", () => {
    const { container } = render(
      <AIFindingsOverlay
        placement={placement}
        findings={[
          box({ label: "Consolidation", category: "pathological" }),
          box({ label: "Right lung", category: "anatomical" }),
          box({ label: "Support device", category: "other" }),
        ]}
      />,
    );

    expect(strokesOf(container)).toEqual([PATHOLOGICAL_STROKE, ANATOMICAL_STROKE, OTHER_STROKE]);
  });

  it("takes the category over a label that matches the other keyword list", () => {
    // A finding the keyword fallback would have called anatomical ("lung"),
    // categorized as pathological by the model. The model wins.
    const { container } = render(
      <AIFindingsOverlay
        placement={placement}
        findings={[box({ label: "Lung mass", category: "pathological" })]}
      />,
    );

    expect(strokesOf(container)).toEqual([PATHOLOGICAL_STROKE]);
  });

  it("falls back to the label for a finding stored without a category", () => {
    const { container } = render(
      <AIFindingsOverlay
        placement={placement}
        findings={[
          box({ label: "Rundherd rechts apikal" }),
          box({ label: "Mediastinum" }),
          // In neither keyword list -- the case the fallback cannot answer, and
          // the reason the category exists at all.
          box({ label: "Pneumothorax" }),
        ]}
      />,
    );

    expect(strokesOf(container)).toEqual([PATHOLOGICAL_STROKE, ANATOMICAL_STROKE, OTHER_STROKE]);
  });

  it("names the category in words next to the label", () => {
    const { container } = render(
      <AIFindingsOverlay
        placement={placement}
        findings={[box({ label: "Consolidation", category: "pathological" })]}
      />,
    );

    expect(container.querySelector("title")?.textContent).toBe(
      "Consolidation — Pathological finding",
    );
  });

  it("renders nothing without findings", () => {
    const { container } = render(<AIFindingsOverlay placement={placement} findings={[]} />);
    expect(container.querySelector("svg")).toBeNull();
  });

  it("counts the findings in the overlay's accessible name, in the UI language", async () => {
    const findings = [box({ category: "pathological" }), box({ category: "anatomical" })];
    const { container, rerender } = render(
      <AIFindingsOverlay placement={placement} findings={findings} />,
    );
    expect(container.querySelector("svg")?.getAttribute("aria-label")).toBe("2 AI findings");

    await i18n.changeLanguage("de");
    rerender(<AIFindingsOverlay placement={placement} findings={findings} />);
    expect(container.querySelector("svg")?.getAttribute("aria-label")).toBe("2 KI-Befunde");
  });

  it.each<[string, Partial<ImagePlacement>, Record<string, string>]>([
    [
      // A portrait image, zoomed and moved partly out of view.
      "an image that is not square",
      { topLeft: [-50, 20], topRight: [350, 20], bottomLeft: [-50, 820] },
      { x: "30", y: "100", width: "160", height: "160" },
    ],
    [
      "a mirrored image",
      { topLeft: [400, 0], topRight: [0, 0], bottomLeft: [400, 400] },
      { x: "160", y: "40", width: "160", height: "80" },
    ],
  ])("draws the box where %s is on screen", (_, where, expected) => {
    const { container } = render(
      <AIFindingsOverlay
        placement={{ ...placement, ...where }}
        findings={[box({ box_2d: [100, 200, 300, 600] })]}
      />,
    );
    const rect = container.querySelector("svg > g > rect")!;
    for (const [name, value] of Object.entries(expected)) {
      expect(Number(rect.getAttribute(name))).toBeCloseTo(Number(value));
    }
  });
});
