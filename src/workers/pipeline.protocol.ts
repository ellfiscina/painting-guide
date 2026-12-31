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
  /** Maximum number of colours k-means finds (tones in the picture). */
  k: number;
  /**
   * When set, the palette groups the tones into at most this many mixes
   * (closest first) while the picture keeps every tone. Left out, each
   * colour is its own swatch (near-duplicates merged).
   */
  mixes?: number;
  /** OKLab separation between k-means colours; the quantize default when left out. */
  separation?: number;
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
export const ENGINE_VERSION = 3;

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
 * Tones the Studio's picture is painted in. Many close tones keep the
 * likeness (mist, stones, branches); the colours list groups them into a few
 * mixes (PipelineSettings.mixes).
 */
export const STUDIO_TONES = 30;
/**
 * Minimum OKLab distance between tones (see QuantizeOptions.minSeparation).
 * Close tones are wanted here, and the default 0.06 made k-means fold and
 * restart dozens of times at 30 tones (4 s instead of 0.15 s).
 */
export const STUDIO_SEPARATION = 0.04;

/**
 * Pipeline settings for a Studio block style with this many mixes (4-16).
 * See BlockStyle. Clusters smooth the photo only lightly, like a
 * paint-by-numbers chart; Poster smooths more, for flatter shapes; Regions
 * use superpixels.
 */
export function styleSettings(style: BlockStyle, mixes: number): Pick<
  PipelineSettings, "smoother" | "radius" | "blur" | "slicSize" | "minAreaPercent" | "k" | "mixes" | "separation"
> {
  const base = { k: STUDIO_TONES, mixes, separation: STUDIO_SEPARATION, slicSize: 8 };
  switch (style) {
    case "poster":
      return { ...base, smoother: "kuwahara", radius: 3, blur: 1, minAreaPercent: 0.05 };
    case "regions":
      return { ...base, smoother: "slic", radius: 3, blur: 0, minAreaPercent: 0.02 };
    default:
      return { ...base, smoother: "kuwahara", radius: 1, blur: 0, minAreaPercent: 0.01 };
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
  /** Distinct mixes the tones allow (look-alikes merged): the most `mixes` can show. */
  maxMixes: number;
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
