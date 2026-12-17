import type { Cluster } from "./types";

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
