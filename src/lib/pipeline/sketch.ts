import { oklabToRgb } from "./colour";
import { cleanRegions, type CleanResult } from "./regions";
import type { Cluster, LabelMap, Oklab } from "./types";

export type SketchOptions = {
  /**
   * Colours closer than this (OKLab distance) share one sketch shape: two
   * shades of grass are one area to draw, a mushroom against grass is not.
   */
  groupDistance: number;
  /** Shapes below this percentage of the image are merged away. */
  minAreaPercent: number;
};

export const DEFAULT_SKETCH_OPTIONS: SketchOptions = { groupDistance: 0.1, minAreaPercent: 1 };

/**
 * Groups similar colours: repeatedly merges the two groups whose
 * pixel-weighted mean colours are closest, until every pair is at least
 * `distance` apart. Returns the group of each cluster and the groups as
 * clusters (weighted mean colour, summed count), sorted dark to light.
 */
export function groupClusters(
  clusters: Cluster[],
  distance: number,
): { groupOf: Uint8Array; groups: Cluster[] } {
  type G = { members: number[]; l: number; a: number; b: number; count: number };
  let gs: G[] = clusters.map((c, i) => ({
    members: [i], ...c.oklab, count: Math.max(c.count, 1e-9),
  }));
  const d2max = distance * distance;
  for (;;) {
    let p = -1, q = -1, best = d2max;
    for (let i = 0; i < gs.length; i++)
      for (let j = i + 1; j < gs.length; j++) {
        const d = (gs[i].l - gs[j].l) ** 2 + (gs[i].a - gs[j].a) ** 2 + (gs[i].b - gs[j].b) ** 2;
        if (d < best) {
          best = d;
          p = i;
          q = j;
        }
      }
    if (p < 0) break;
    const x = gs[p], y = gs[q], n = x.count + y.count;
    const merged: G = {
      members: [...x.members, ...y.members],
      l: (x.l * x.count + y.l * y.count) / n,
      a: (x.a * x.count + y.a * y.count) / n,
      b: (x.b * x.count + y.b * y.count) / n,
      count: n,
    };
    gs = gs.filter((_, i) => i !== p && i !== q);
    gs.push(merged);
  }
  gs.sort((x, y) => x.l - y.l || x.a - y.a || x.b - y.b || x.members[0] - y.members[0]);
  const groupOf = new Uint8Array(clusters.length);
  const groups: Cluster[] = gs.map((g, index) => {
    for (const m of g.members) groupOf[m] = index;
    const oklab: Oklab = { l: g.l, a: g.a, b: g.b };
    return { index, oklab, ...oklabToRgb(oklab), count: Math.round(g.count) };
  });
  return { groupOf, groups };
}

/**
 * Sketch shapes for the first painting step: fewer and bigger than the
 * colour blocks. Similar colours are grouped (see groupClusters), then the
 * grouped map is cleaned like the colour blocks but with a larger minimum
 * area. Trace the result with traceOutlines.
 */
export function sketchRegions(
  map: LabelMap,
  clusters: Cluster[],
  options: Partial<SketchOptions> = {},
): CleanResult {
  const { groupDistance, minAreaPercent } = { ...DEFAULT_SKETCH_OPTIONS, ...options };
  const { groupOf, groups } = groupClusters(clusters, groupDistance);
  const labels = new Uint8Array(map.labels.length);
  for (let i = 0; i < labels.length; i++) labels[i] = groupOf[map.labels[i]];
  return cleanRegions({ width: map.width, height: map.height, labels }, groups, minAreaPercent);
}
