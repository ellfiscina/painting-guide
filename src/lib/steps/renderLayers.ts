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
};

export type LayerState = "done" | "current" | "future";

/** One SVG <path>. Stroke widths are screen px: use vector-effect="non-scaling-stroke". */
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
 * - future steps: thin grey pencil outline only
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
        if (r.d) pencil.push({ key, d: r.d, state, fill: "none", stroke: s.pencil, strokeWidth: s.pencilWidth });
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
