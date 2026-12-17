// Messages between the /lab page and pipeline.worker.ts.
import type { Cluster } from "@/lib/pipeline/types";
import type { ClusterValue } from "@/lib/pipeline/values";
import type { PaintSet, Swatch } from "@/lib/paint";
import type { LayerRegion, Medium, Step } from "@/lib/steps";

export type Smoother = "kuwahara" | "slic";
export type PaletteMethod = "kmeans" | "meanshift";

export type PipelineSettings = {
  smoother: Smoother;
  palette: PaletteMethod;
  /** SLIC cell size in px. */
  slicSize: number;
  /** Mean-shift bandwidth (OKLab). */
  bandwidth: number;
  /** Maximum number of colours, 4-16 (near-duplicates are dropped). */
  k: number;
  /** Kuwahara radius, 2-8. */
  radius: number;
  /** Regions below this percentage of the image are merged. */
  minAreaPercent: number;
  /** Outline simplification tolerance in px. */
  tolerance: number;
  /** Sketch shapes below this percentage of the image are merged. */
  sketchAreaPercent: number;
  seed: number;
  /** Paints the recipes may use. */
  paintSet: PaintSet;
  /** Sets the order of the painting steps. */
  medium: Medium;
};

export const STAGES = ["load", "smooth", "quantize", "clean", "swatch", "values", "sketch", "palette", "outlines", "steps", "render"] as const;
export type Stage = (typeof STAGES)[number];

/** Time per stage in ms; null when the stage's result was reused from cache. */
export type StageTimings = Record<Stage, number | null>;

export type PipelineRequest = {
  type: "run";
  requestId: number;
  /** Identifies the photo; a new key with a file replaces the cached photo. */
  imageKey: string;
  /** Needed only when the worker does not hold this imageKey yet. */
  file?: Blob;
  settings: PipelineSettings;
};

export type ClusterInfo = Cluster & ClusterValue;

export type PipelineResult = {
  type: "result";
  requestId: number;
  imageKey: string;
  width: number;
  height: number;
  /** RGBA buffers, width * height * 4 bytes each. */
  original: ArrayBuffer;
  smoothed: ArrayBuffer;
  blocks: ArrayBuffer;
  values: ArrayBuffer;
  /** Sketch lines as one SVG path (stroke only). */
  sketch: string;
  sketchShapes: number;
  clusters: ClusterInfo[];
  /** Merged swatches, dark to light, each with a recipe. */
  palette: Swatch[];
  regionCount: number;
  /** Painting steps: the sketch first, then colour layers in medium order. */
  steps: Step[];
  /** Colour-block regions as outlines in their palette colour, for the step layers. */
  layers: LayerRegion[];
  timings: StageTimings;
  totalMs: number;
};

export type PipelineError = {
  type: "error";
  requestId: number;
  /** True when the worker needs the file sent again. */
  needsFile?: boolean;
  message: string;
};

export type PipelineResponse = PipelineResult | PipelineError;
