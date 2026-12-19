import { gaussianBlur } from "./blur";
import { imageToOklab } from "./colour";
import { majorityFilter } from "./regions";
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
): ClusterValue[] {
  const o = { ...DEFAULT_VALUE_OPTIONS, ...options };
  const total = clusters.reduce((s, c) => s + c.count, 0) || 1;
  const values: ClusterValue[] = clusters.map((c) => ({
    cluster: c.index,
    lightness: c.oklab.l,
    band: c.oklab.l < o.darkBelow ? "dark" : c.oklab.l >= o.lightFrom ? "light" : "mid",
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
};

export const DEFAULT_VALUE_MAP_OPTIONS: ValueMapOptions = { levels: 5, clip: 0.02, blur: 1.5 };

/**
 * A value study: the image in a few flat steps of grey, from its own darkest
 * to its own lightest value. Lightness (OKLab L) is stretched between the
 * clip and 1 - clip quantiles, then split into equal steps, so a dark forest
 * still shows its lights and darks instead of landing in one band. Pass a
 * smoothed image (the one the colours are clustered on) for flat shapes.
 */
export function valueMap(image: RgbaImage, options: Partial<ValueMapOptions> = {}): RgbaImage {
  const { levels, clip, blur } = { ...DEFAULT_VALUE_MAP_OPTIONS, ...options };
  const steps = Math.max(2, Math.round(levels));
  const { width, height } = image;
  const n = width * height;
  const L = gaussianBlur(imageToOklab(image.data).L, width, height, blur);
  const sorted = L.slice().sort();
  const lo = sorted[Math.min(n - 1, Math.floor(clip * n))];
  const hi = sorted[Math.max(0, Math.ceil((1 - clip) * n) - 1)];
  const span = Math.max(hi - lo, 1e-6);
  const labels = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const t = (L[i] - lo) / span;
    labels[i] = Math.max(0, Math.min(steps - 1, Math.floor(t * steps)));
  }
  // Two passes of a 3x3 majority filter tidy the edges between steps.
  const tidy = majorityFilter(majorityFilter({ width, height, labels })).labels;
  const data = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    // Even greys from near-black to white, like a printed value scale.
    const g = Math.round(VALUE_MAP_DARK + ((255 - VALUE_MAP_DARK) * tidy[i]) / (steps - 1));
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = g;
    data[i * 4 + 3] = 255;
  }
  return { width, height, data };
}

/** Grey of the darkest value step. */
export const VALUE_MAP_DARK = 34;
