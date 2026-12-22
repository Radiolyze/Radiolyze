import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { FindingBox, FindingCategory } from "@/types/radiology";
import type { ImagePlacement } from "@/hooks/useImagePlacement";
import { cn } from "@/lib/utils";

interface AIFindingsOverlayProps {
  /** Only those of the image on screen. */
  findings: FindingBox[];
  placement: ImagePlacement;
  className?: string;
}

/** The size of MedGemma's coordinate space along each side of the image. */
const BOX_SCALE = 1000;

/**
 * SVG overlay that renders MedGemma bounding boxes on top of the DICOM viewport.
 *
 * MedGemma returns box_2d = [y_min, x_min, y_max, x_max], normalized to
 * [0, 1000] along each side of the image. `placement` says where the image is
 * on screen, so the boxes stay on it when it is zoomed, moved or not square.
 */
export function AIFindingsOverlay({ findings, placement, className }: AIFindingsOverlayProps) {
  const { t } = useTranslation("viewer");
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  if (findings.length === 0) return null;

  const { topLeft, topRight, bottomLeft } = placement;
  const toScreen = (x: number, y: number) =>
    [0, 1].map(
      (axis) =>
        topLeft[axis] +
        (x / BOX_SCALE) * (topRight[axis] - topLeft[axis]) +
        (y / BOX_SCALE) * (bottomLeft[axis] - topLeft[axis]),
    );

  return (
    <svg
      className={cn("absolute inset-0 w-full h-full pointer-events-none", className)}
      aria-label={t("findings.overlayLabel", { count: findings.length })}
    >
      {findings.map((finding, index) => {
        const [yMin, xMin, yMax, xMax] = finding.box_2d;
        const from = toScreen(xMin, yMin);
        const to = toScreen(xMax, yMax);
        const [x1, x2] = [from[0], to[0]].sort((a, b) => a - b);
        const [y1, y2] = [from[1], to[1]].sort((a, b) => a - b);
        const width = x2 - x1;
        const height = y2 - y1;
        const isHovered = hoveredIndex === index;
        const category = resolveCategory(finding);
        const { stroke, fill, labelBg } = CATEGORY_COLORS[category];

        // Label: place above the box; if box is at the very top, place below instead
        const labelY = y1 > 40 ? y1 - 6 : y2 + 20;
        const labelAnchorX = x1 + 4;

        return (
          <g
            key={index}
            onMouseEnter={() => setHoveredIndex(index)}
            onMouseLeave={() => setHoveredIndex(null)}
          >
            {/* The category reaches the box as colour only, which a reader with
                a red-green or blue-yellow deficiency cannot separate. The title
                names it in words for the tooltip and the accessibility tree. */}
            <title>
              {t("findings.boxTitle", {
                label: finding.label,
                category: t(`findings.categories.${category}`),
              })}
            </title>

            {/* Bounding box rectangle */}
            <rect
              x={x1}
              y={y1}
              width={width}
              height={height}
              fill={isHovered ? fill.hovered : fill.normal}
              stroke={stroke}
              strokeWidth={isHovered ? 4 : 2.5}
              strokeLinejoin="round"
            />

            {/* Corner accents for cleaner look */}
            <CornerAccents x1={x1} y1={y1} x2={x2} y2={y2} stroke={stroke} />

            {/* Label background: the only part that takes the mouse. The box lets it
                through, so that a finding can be measured from edge to edge. */}
            <rect
              x={labelAnchorX - 2}
              y={labelY - 14}
              width={estimateLabelWidth(finding.label, finding.confidence)}
              height={17}
              rx={3}
              fill={labelBg}
              opacity={isHovered ? 1 : 0.85}
              pointerEvents="all"
            />

            {/* Label text */}
            <text
              x={labelAnchorX}
              y={labelY - 2}
              fontSize={11}
              fontFamily="ui-monospace, monospace"
              fontWeight="600"
              fill="white"
              style={{ textShadow: "0 1px 2px rgba(0,0,0,0.8)" }}
            >
              {finding.label}
              {finding.confidence !== undefined && (
                <tspan opacity={0.8}> {Math.round(finding.confidence * 100)}%</tspan>
              )}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** Small L-shaped accents at the corners of the bounding box. */
function CornerAccents({
  x1,
  y1,
  x2,
  y2,
  stroke,
}: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  stroke: string;
}) {
  const len = 12;
  const w = 3;
  const corners = [
    // top-left
    `M${x1},${y1 + len} L${x1},${y1} L${x1 + len},${y1}`,
    // top-right
    `M${x2 - len},${y1} L${x2},${y1} L${x2},${y1 + len}`,
    // bottom-left
    `M${x1},${y2 - len} L${x1},${y2} L${x1 + len},${y2}`,
    // bottom-right
    `M${x2 - len},${y2} L${x2},${y2} L${x2},${y2 - len}`,
  ];
  return (
    <>
      {corners.map((d, i) => (
        <path key={i} d={d} stroke={stroke} strokeWidth={w} fill="none" strokeLinecap="round" />
      ))}
    </>
  );
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Fallback classification for findings that carry no `category`: everything
 * stored before the backend published the field (#298), plus a response where
 * the model left it out.
 *
 * Both lists are bilingual, but they are also *closed* while the model's output
 * is not — "Pneumothorax", "Kardiomegalie" and "Spiculae" are in neither, and
 * fall through to "other". That is why this is the fallback and not the rule:
 * a silently wrong colour is worse in a reporting overlay than a neutral one.
 * Do not grow these lists; fix the category at the source instead.
 */
const PATHOLOGICAL_KEYWORDS = [
  "rundherd",
  "nodule",
  "mass",
  "tumor",
  "infiltrat",
  "erguss",
  "effusion",
  "fraktur",
  "fracture",
  "atelektase",
  "atelectasis",
  "lesion",
  "läsion",
  "konsolidierung",
  "consolidation",
  "pneumonie",
  "pneumonia",
  "ödem",
  "edema",
  "vergrößer",
  "enlarged",
  "patholog",
];

const ANATOMICAL_KEYWORDS = [
  "lunge",
  "lung",
  "mediastinum",
  "zwerchfell",
  "diaphragm",
  "herz",
  "heart",
  "herzsilhouette",
  "rippe",
  "rib",
  "wirbel",
  "vertebra",
  "trachea",
  "knochen",
  "bone",
  "hilus",
  "hilum",
  "aorta",
  "gefäß",
  "vessel",
];

type BoxColors = {
  stroke: string;
  fill: { normal: string; hovered: string };
  labelBg: string;
};

const CATEGORY_COLORS: Record<FindingCategory, BoxColors> = {
  // Red-orange for pathological findings
  pathological: {
    stroke: "rgba(239, 68, 68, 0.95)",
    fill: {
      normal: "rgba(239, 68, 68, 0.08)",
      hovered: "rgba(239, 68, 68, 0.18)",
    },
    labelBg: "rgba(185, 28, 28, 0.92)",
  },
  // Cyan-blue for anatomical structures
  anatomical: {
    stroke: "rgba(6, 182, 212, 0.90)",
    fill: {
      normal: "rgba(6, 182, 212, 0.06)",
      hovered: "rgba(6, 182, 212, 0.15)",
    },
    labelBg: "rgba(8, 145, 178, 0.90)",
  },
  // Amber for anything the model did not classify
  other: {
    stroke: "rgba(245, 158, 11, 0.90)",
    fill: {
      normal: "rgba(245, 158, 11, 0.07)",
      hovered: "rgba(245, 158, 11, 0.16)",
    },
    labelBg: "rgba(180, 83, 9, 0.90)",
  },
};

/**
 * The model's own category wins; the keyword lists above only answer for a
 * finding that carries none.
 */
function resolveCategory(finding: FindingBox): FindingCategory {
  if (finding.category) return finding.category;

  const labelLower = finding.label.toLowerCase();
  if (PATHOLOGICAL_KEYWORDS.some((kw) => labelLower.includes(kw))) return "pathological";
  if (ANATOMICAL_KEYWORDS.some((kw) => labelLower.includes(kw))) return "anatomical";
  return "other";
}

/** Rough character-count-based width estimate for the label background rect. */
function estimateLabelWidth(label: string, confidence?: number): number {
  const text = confidence !== undefined ? `${label} ${Math.round(confidence * 100)}%` : label;
  return Math.min(text.length * 6.5 + 8, 400);
}
