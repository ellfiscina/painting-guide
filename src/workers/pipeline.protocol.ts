// Messages between the pages and pipeline.worker.ts.
import type { BlockStyle, Cluster } from "@/lib/pipeline/types";
import { isFullCrop, type Crop } from "@/lib/pipeline/size";
import type { SourcePixels } from "@/lib/projects/types";
import type { ClusterValue } from "@/lib/pipeline/values";
import type { PaintSet, Recipe, Swatch } from "@/lib/paint";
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
  /** Blur in px after the Kuwahara filter; 0 for none. */
  blur: number;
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
  /** Part of the photo to use; the whole photo when left out. */
  crop?: Crop;
};

/**
 * Version of what the pipeline and steps engine make from the same pixels and
 * settings. Bump it whenever a change gives different regions, palette or
 * steps, so saved paintings know their steps may have been rebuilt.
 */
export const ENGINE_VERSION = 2;

/** Pipeline settings the user does not choose in the app (the lab can change them). */
export const DEFAULT_PIPELINE_SETTINGS: Omit<PipelineSettings, "paintSet" | "medium" | "k" | "crop"> = {
  smoother: "kuwahara",
  palette: "kmeans",
  slicSize: 12,
  bandwidth: 0.05,
  radius: 3,
  blur: 1,
  minAreaPercent: 0.25,
  tolerance: 1.5,
  sketchAreaPercent: 1,
  seed: 1,
};

/**
 * Smallest colour block, as a percentage of the image, for the app's Detail
 * slider (k colours, 4-16). More colours also keep smaller shapes: 0.25 % at
 * 4 colours down to MIN_BLOCK_PERCENT at 16, so a
 * detailed result shows grass blades and the shading on a mushroom cap
 * instead of more colours on the same big blobs.
 */
export function detailMinArea(k: number): number {
  const t = Math.max(0, Math.min(1, (k - 4) / 12));
  return Math.round(0.25 * (MIN_BLOCK_PERCENT / 0.25) ** t * 1000) / 1000;
}

/**
 * Smallest block at the highest detail, in every style (% of the image,
 * about 135 px of a 600 x 450 image). Smaller blocks add hundreds of
 * regions, each two SVG paths on the step screens, without adding anything
 * a beginner would paint.
 */
export const MIN_BLOCK_PERCENT = 0.05;

/**
 * Pipeline settings for a block style at a Detail level (k colours, 4-16).
 * See BlockStyle. Poster keeps blocks half the size of the others (never
 * below MIN_BLOCK_PERCENT), and
 * regions use smaller superpixels as detail goes up.
 */
export function styleSettings(style: BlockStyle, k: number): Pick<PipelineSettings, "smoother" | "radius" | "blur" | "slicSize" | "minAreaPercent"> {
  const minAreaPercent = detailMinArea(k);
  switch (style) {
    case "poster":
      return {
        smoother: "kuwahara", radius: 2, blur: 0, slicSize: 12,
        minAreaPercent: Math.max(MIN_BLOCK_PERCENT, Math.round((minAreaPercent / 2) * 1000) / 1000),
      };
    case "regions":
      return { smoother: "slic", radius: 3, blur: 0, slicSize: Math.round(14 - ((Math.max(4, Math.min(16, k)) - 4) / 12) * 6), minAreaPercent };
    default:
      return { smoother: "kuwahara", radius: 3, blur: 1, slicSize: 12, minAreaPercent };
  }
}

export const STAGES = ["load", "smooth", "quantize", "clean", "swatch", "values", "study", "sketch", "drawing", "palette", "outlines", "steps", "render"] as const;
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
  /**
   * Pixels this photo was processed from before (a saved project). Sent with
   * the file; used in place of decoding the file while the crop matches.
   */
  pixels?: SourcePixels;
  settings: PipelineSettings;
};

export type ClusterInfo = Cluster & ClusterValue;

export type PipelineResult = {
  type: "result";
  requestId: number;
  imageKey: string;
  /** The photo and crop these pixels are from (imageCacheKey). */
  pixelsKey: string;
  width: number;
  height: number;
  /** RGBA buffers, width * height * 4 bytes each. */
  original: ArrayBuffer;
  smoothed: ArrayBuffer;
  blocks: ArrayBuffer;
  /** Value study: five flat greys from the photo's darkest to its lightest. */
  values: ArrayBuffer;
  /** Pencil contour drawing from the photo's edges, ink on white. */
  drawing: ArrayBuffer;
  /** Sketch shapes' borders as one SVG path (stroke only); the lab compares it with `drawing`. */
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

/** Asks for the recipe of one colour (the eyedropper). Pass the watercolour set for watercolour. */
export type RecipeRequest = { type: "recipe"; requestId: number; hex: string; paintSet: PaintSet };
/** `recipe` is null when the search failed. */
export type RecipeResponse = { type: "recipe"; requestId: number; recipe: Recipe | null };

export type PipelineResponse = PipelineResult | PipelineError;

/** Identifies a photo and its crop: the key of the 600 px pipeline input. */
export function imageCacheKey(imageKey: string, crop: Crop | undefined): string {
  return isFullCrop(crop)
    ? imageKey
    : `${imageKey}|crop${[crop!.x, crop!.y, crop!.w, crop!.h].map((v) => v.toFixed(4)).join(",")}`;
}
