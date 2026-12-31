import type { Step } from "./buildSteps";

/** A colour-block region as the layers need it. */
export type LayerRegion = {
  id: number;
  /**
   * Area to fill, as SVG path data (closed rings; evenodd). Trace it close
   * to the pixels so neighbouring fills meet without gaps.
   */
  fill: string;
  /** Smoothed outline for the pencil and current-step lines. */
  d: string;
  /** Palette colour of the region. */
  hex: string;
  /** The palette swatch the region is painted with. */
  swatchId?: string;
};

export type LayerStyle = {
  accent: string;
  /** Current step outline width in screen px (non-scaling). */
  currentWidth: number;
  dash: string;
  pencil: string;
  pencilWidth: number;
  /** Dashed line that keeps marking reserved (leave-white) areas after their step. */
  reserveDash: string;
  /** Sketch lines while the sketch step is current. */
  sketchInk: string;
  sketchWidth: number;
  paper: string;
  /**
   * Draw a pencil outline round every region of a future step. Off when the
   * contour drawing is shown under the scene instead: with many small blocks
   * their outlines are a tangle.
   */
  futureOutlines: boolean;
};

export const DEFAULT_LAYER_STYLE: LayerStyle = {
  accent: "#C4553A",
  currentWidth: 3,
  dash: "8 6",
  pencil: "#A79C92",
  pencilWidth: 1,
  reserveDash: "4 4",
  sketchInk: "#2A2420",
  sketchWidth: 1.5,
  paper: "#FFFFFF",
  futureOutlines: true,
};

export type LayerState = "done" | "current" | "future";

/** One SVG <path>. Stroke widths are screen px (the app's SceneSvg converts them to user units). */
export type LayerPath = {
  key: string;
  d: string;
  state: LayerState;
  fill: string;
  stroke: string;
  strokeWidth: number;
  strokeDasharray?: string;
};

export type LayerScene = {
  width: number;
  height: number;
  background: string;
  /** Draw in order. */
  paths: LayerPath[];
};

/**
 * What the canvas shows at a given step, as plain SVG data:
 * - done steps: regions filled with their colour
 * - current step: filled, with a dashed accent outline on top (a reserve
 *   step is "filled" with paper white)
 * - future steps: thin grey pencil outline only (or nothing, with
 *   futureOutlines off)
 * - done reserve steps: paper white with a dashed pencil line, so the
 *   areas to keep white stay visible while painting around them
 * While the sketch step is current, only the sketch lines are drawn.
 */
export function renderLayers(
  steps: Step[],
  regions: LayerRegion[],
  currentIndex: number,
  frame: { width: number; height: number; sketch: string },
  style: Partial<LayerStyle> = {},
): LayerScene {
  const s = { ...DEFAULT_LAYER_STYLE, ...style };
  const scene: LayerScene = { width: frame.width, height: frame.height, background: s.paper, paths: [] };
  const current = Math.max(0, Math.min(currentIndex, steps.length - 1));
  const step = steps[current];
  if (!step || step.kind === "sketch") {
    scene.paths.push({
      key: "sketch", d: frame.sketch, state: "current",
      fill: "none", stroke: s.sketchInk, strokeWidth: s.sketchWidth,
    });
    return scene;
  }

  const byId = new Map(regions.map((r) => [r.id, r]));
  const fills: LayerPath[] = [];
  const pencil: LayerPath[] = [];
  const outline: LayerPath[] = [];
  for (const st of steps) {
    if (st.kind === "sketch") continue;
    const state: LayerState = st.index < current ? "done" : st.index === current ? "current" : "future";
    for (const id of st.regionIds) {
      const r = byId.get(id);
      if (!r) continue;
      const colour = st.kind === "reserve" ? s.paper : r.hex;
      const key = `${st.id}#${id}`;
      if (state === "future") {
        if (r.d && s.futureOutlines) pencil.push({ key, d: r.d, state, fill: "none", stroke: s.pencil, strokeWidth: s.pencilWidth });
        continue;
      }
      // A hairline in the fill colour hides seams between neighbouring fills.
      if (r.fill) fills.push({ key, d: r.fill, state, fill: colour, stroke: colour, strokeWidth: 1 });
      if (state === "done" && st.kind === "reserve" && r.d)
        pencil.push({
          key: `${key}:reserve`, d: r.d, state, fill: "none",
          stroke: s.pencil, strokeWidth: s.pencilWidth, strokeDasharray: s.reserveDash,
        });
      if (state === "current" && r.d)
        outline.push({
          key: `${key}:outline`, d: r.d, state, fill: "none",
          stroke: s.accent, strokeWidth: s.currentWidth, strokeDasharray: s.dash,
        });
    }
  }
  scene.paths = [...fills, ...pencil, ...outline];
  return scene;
}

export type HighlightStyle = {
  accent: string;
  dash: string;
  /** Selected outline width in screen px. */
  width: number;
  /** Opacity of the regions that are not selected. */
  dim: number;
  /** Thin line around every region, so dimmed shapes stay readable. */
  line: string;
  lineWidth: number;
  /**
   * Only the picked colour's shapes, on a clear background, to lay over the
   * blocks drawn as pixels (far fewer paths when there are thousands of shapes).
   */
  pickedOnly?: boolean;
  paper: string;
};

export const DEFAULT_HIGHLIGHT_STYLE: HighlightStyle = {
  accent: "#C4553A",
  dash: "8 6",
  width: 3,
  dim: 0.3,
  line: "#2A2420",
  lineWidth: 0.75,
  paper: "#FFFFFF",
};

/**
 * The colour blocks with one palette colour picked out: its regions are
 * drawn in full with a dashed accent outline, every other region is faded
 * towards the paper and keeps a thin line. With no selection (null), all
 * blocks are drawn in full.
 */
export function highlightLayers(
  regions: LayerRegion[],
  swatchId: string | null,
  frame: { width: number; height: number },
  style: Partial<HighlightStyle> = {},
): LayerScene {
  const s = { ...DEFAULT_HIGHLIGHT_STYLE, ...style };
  const fills: LayerPath[] = [];
  const lines: LayerPath[] = [];
  const outline: LayerPath[] = [];
  for (const r of regions) {
    const picked = swatchId === null || r.swatchId === swatchId;
    const state: LayerState = swatchId !== null && picked ? "current" : "done";
    const key = String(r.id);
    if (s.pickedOnly && !(swatchId !== null && picked)) continue;
    if (r.fill) {
      const fill = picked ? r.hex : fade(r.hex, s.paper, s.dim);
      fills.push({ key, d: r.fill, state, fill, stroke: fill, strokeWidth: 1 });
    }
    if (!r.d || swatchId === null) continue;
    if (picked) {
      outline.push({
        key: `${key}:outline`, d: r.d, state, fill: "none",
        stroke: s.accent, strokeWidth: s.width, strokeDasharray: s.dash,
      });
    } else if (s.lineWidth > 0) {
      lines.push({ key: `${key}:line`, d: r.d, state, fill: "none", stroke: s.line, strokeWidth: s.lineWidth });
    }
  }
  return { width: frame.width, height: frame.height, background: s.pickedOnly ? "transparent" : s.paper, paths: [...fills, ...lines, ...outline] };
}

/** Mixes `hex` towards `paper`, keeping `amount` of the colour. */
function fade(hex: string, paper: string, amount: number): string {
  const ch = (h: string, i: number) => parseInt(h.slice(1 + 2 * i, 3 + 2 * i), 16);
  const out = [0, 1, 2].map((i) => Math.round(ch(hex, i) * amount + ch(paper, i) * (1 - amount)));
  return `#${out.map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}
