import { gaussianBlur } from "./blur";
import { imageToOklab } from "./colour";
import { cleanRegions, majorityFilter } from "./regions";
import type { Cluster, RgbaImage } from "./types";

export type ValueBand = "dark" | "mid" | "light";

export type ValueOptions = {
  /** OKLab L below this is dark. */
  darkBelow: number;
  /** OKLab L at or above this is light. */
  lightFrom: number;
  /** Highlights cover less than this fraction of the image, in total. */
  highlightMaxCoverage: number;
};

export const DEFAULT_VALUE_OPTIONS: ValueOptions = {
  // OKLab L is roughly perceptual: 0.40 ≈ CIELAB L* 30, 0.72 ≈ L* 66.
  darkBelow: 0.4,
  lightFrom: 0.72,
  highlightMaxCoverage: 0.05,
};

export type ClusterValue = {
  cluster: number;
  lightness: number;
  band: ValueBand;
  /** Fraction of the image this cluster covers. */
  coverage: number;
  highlight: boolean;
};

/**
 * Classifies clusters as dark / mid / light by OKLab lightness and flags
 * highlights: starting from the lightest cluster and going darker, light
 * clusters are highlights while their combined coverage stays under
 * highlightMaxCoverage (5% by default). A large lightest area (e.g. a white
 * sky) is therefore never a highlight. `count` is used as area, so pass
 * clusters whose counts reflect the cleaned regions.
 */
export function valueBands(
  clusters: Cluster[],
  options: Partial<ValueOptions> = {},
  /**
   * The value study's range (lightnessRange). When given, bands follow its
   * five steps instead of fixed lightness: the two darkest steps are dark,
   * the two lightest are light, so labels match what the Values view shows.
   */
  range?: LightnessRange,
): ClusterValue[] {
  const o = { ...DEFAULT_VALUE_OPTIONS, ...options };
  const total = clusters.reduce((s, c) => s + c.count, 0) || 1;
  const band = (l: number): ValueBand => {
    if (!range) return l < o.darkBelow ? "dark" : l >= o.lightFrom ? "light" : "mid";
    const step = valueStep(l, range, DEFAULT_VALUE_MAP_OPTIONS.levels);
    return step <= 1 ? "dark" : step >= 3 ? "light" : "mid";
  };
  const values: ClusterValue[] = clusters.map((c) => ({
    cluster: c.index,
    lightness: c.oklab.l,
    band: band(c.oklab.l),
    coverage: c.count / total,
    highlight: false,
  }));
  const lightestFirst = values
    .filter((v) => v.coverage > 0)
    .sort((p, q) => q.lightness - p.lightness || p.cluster - q.cluster);
  let covered = 0;
  for (const v of lightestFirst) {
    if (v.band !== "light" || covered + v.coverage >= o.highlightMaxCoverage) break;
    v.highlight = true;
    covered += v.coverage;
  }
  return values;
}

export type ValueMapOptions = {
  /** Number of grey steps, 2 (notan) or more. */
  levels: number;
  /**
   * Share of pixels, at each end, left out when finding the darkest and
   * lightest values, so a few specks don't set the scale.
   */
  clip: number;
  /** Blur in px before splitting into steps, so texture reads as one value. */
  blur: number;
  /**
   * Value patches smaller than this percentage of the image are merged into
   * the neighbour closest in value, so the study shows a few big masses
   * rather than speckle. Leave it out for the default of the step count
   * (see valueMinArea); 0 turns it off.
   */
  minAreaPercent?: number;
};

export const DEFAULT_VALUE_MAP_OPTIONS: ValueMapOptions = { levels: 5, clip: 0.02, blur: 1.5 };

/**
 * Smallest value patch kept, in % of the image, for a study in `levels`
 * greys. Fewer greys are meant to be read as bigger masses: a two-value
 * notan keeps nothing much under 1/200 of the picture; five values keep
 * patches a quarter that size, so a lit trunk or a moon survives.
 */
export function valueMinArea(levels: number): number {
  return levels <= 2 ? 0.5 : levels === 3 ? 0.3 : 0.12;
}

/**
 * A small patch at least this many steps lighter or darker than every
 * neighbour is kept in a study of five or more greys (a sun, a moon, a
 * dark doorway). Fewer greys merge every small patch.
 */
const KEEP_STEPS = 3;

/**
 * A value study: the image in a few flat steps of grey, from its own darkest
 * to its own lightest value. Lightness (OKLab L) is stretched between the
 * clip and 1 - clip quantiles, then split into equal steps, so a dark forest
 * still shows its lights and darks instead of landing in one band. Pass a
 * smoothed image (the one the colours are clustered on) for flat shapes.
 */
export function valueMap(image: RgbaImage, options: Partial<ValueMapOptions> = {}): RgbaImage {
  const { levels, clip, blur, minAreaPercent } = { ...DEFAULT_VALUE_MAP_OPTIONS, ...options };
  const steps = Math.max(2, Math.round(levels));
  const { width, height } = image;
  const n = width * height;
  const L = studyLightness(image, blur);
  const range = rangeOf(L, clip);
  const labels = new Uint8Array(n);
  for (let i = 0; i < n; i++) labels[i] = valueStep(L[i], range, steps);
  const minArea = minAreaPercent ?? valueMinArea(steps);
  // Two passes of a 3x3 majority filter tidy the edges between steps, then
  // specks are merged into the surrounding value.
  const tidy = minArea > 0
    ? cleanRegions({ width, height, labels }, stepClusters(steps), minArea, {
        keepDistinct: steps >= 5 ? (KEEP_STEPS - 0.5) / (steps - 1) : Infinity,
      }).labels
    : majorityFilter(majorityFilter({ width, height, labels })).labels;
  const data = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    // Even greys from near-black to white, like a printed value scale.
    const g = Math.round(VALUE_MAP_DARK + ((255 - VALUE_MAP_DARK) * tidy[i]) / (steps - 1));
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = g;
    data[i * 4 + 3] = 255;
  }
  return { width, height, data };
}

/** One grey "cluster" per value step, for cleanRegions (L from 0 to 1). */
function stepClusters(steps: number): Cluster[] {
  return Array.from({ length: steps }, (_, i) => {
    const l = i / (steps - 1);
    const g = Math.round(l * 255);
    return { index: i, oklab: { l, a: 0, b: 0 }, rgb: [g, g, g] as [number, number, number], hex: "", count: 0 };
  });
}

/** The darkest and lightest lightness of a value study (OKLab L). */
export type LightnessRange = { lo: number; hi: number };

function studyLightness(image: RgbaImage, blur: number): Float32Array {
  return gaussianBlur(imageToOklab(image.data).L, image.width, image.height, blur);
}

function rangeOf(L: Float32Array, clip: number): LightnessRange {
  const n = L.length;
  const sorted = L.slice().sort();
  return {
    lo: sorted[Math.min(n - 1, Math.floor(clip * n))],
    hi: sorted[Math.max(0, Math.ceil((1 - clip) * n) - 1)],
  };
}

/** The range valueMap stretches between, for the same image and options. */
export function lightnessRange(image: RgbaImage, options: Partial<ValueMapOptions> = {}): LightnessRange {
  const { clip, blur } = { ...DEFAULT_VALUE_MAP_OPTIONS, ...options };
  return rangeOf(studyLightness(image, blur), clip);
}

/** Which of `levels` equal steps between range.lo and range.hi a lightness falls in. */
export function valueStep(l: number, range: LightnessRange, levels: number): number {
  const t = (l - range.lo) / Math.max(range.hi - range.lo, 1e-6);
  return Math.max(0, Math.min(levels - 1, Math.floor(t * levels)));
}

/** Grey of the darkest value step. */
export const VALUE_MAP_DARK = 34;
