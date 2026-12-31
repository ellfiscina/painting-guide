import { converter, differenceCiede2000 } from "culori";
import type { Cluster, Oklab } from "@/lib/pipeline/types";
import { oklabToRgb } from "@/lib/pipeline/colour";
import type { PaintSet } from "./paints";
import { findRecipe, type Recipe, type RecipeOptions } from "./recipe";

export type Swatch = {
  /** Stable within one palette: the cluster indices joined, e.g. "3+5". */
  id: string;
  /** Cluster indices (label-map values) painted with this colour. */
  clusters: number[];
  /** Target colour. */
  hex: string;
  oklab: Oklab;
  /** Pixels covered by the merged clusters. */
  count: number;
  recipe: Recipe;
};

export type PaletteOptions = {
  /** Clusters closer than this (ΔE2000) share one swatch. */
  mergeBelow: number;
  /** Keep merging, closest pair first, until at most this many swatches remain. */
  maxSwatches?: number;
  recipe?: Partial<RecipeOptions>;
};

/**
 * Colours closer than 6 ΔE look the same as swatches and as mixes, so the
 * list would show twins (a misty photo gave sixteen colours only 5 apart).
 * Much higher starts swallowing real accents: at 8, the moss on an island and
 * its green reflection merge into the dark water.
 */
export const DEFAULT_PALETTE_OPTIONS: PaletteOptions = { mergeBelow: 6 };

const toLab = converter("lab");
const deltaE2000 = differenceCiede2000();

export type ClusterGroup = {
  clusters: number[]; oklab: Oklab; count: number; lab: ReturnType<typeof toLab>;
  /** Colours of the clusters in the group. */
  members: Oklab[];
};

const mean = (p: ClusterGroup, q: ClusterGroup): Oklab => {
  const n = p.count + q.count;
  return {
    l: (p.oklab.l * p.count + q.oklab.l * q.count) / n,
    a: (p.oklab.a * p.count + q.oklab.a * q.count) / n,
    b: (p.oklab.b * p.count + q.oklab.b * q.count) / n,
  };
};
const okDist = (x: Oklab, y: Oklab) => Math.hypot(x.l - y.l, x.a - y.a, x.b - y.b);
/** How far the group's colour would move from its furthest member if p and q merged. */
const drift = (p: ClusterGroup, q: ClusterGroup): number => {
  const m = mean(p, q);
  let worst = 0;
  for (const c of p.members) worst = Math.max(worst, okDist(c, m));
  for (const c of q.members) worst = Math.max(worst, okDist(c, m));
  return worst;
};

/**
 * Groups clusters for the palette: clusters closer than mergeBelow are
 * merged (closest pair first, area-weighted OKLab mean). Then, until at most
 * maxSwatches remain, the pair whose merge moves the mix least from its
 * furthest member merges: the area-weighted mean is pulled toward big
 * areas, so merging a small bright accent (a sun, a red umbrella) into a big
 * dull neighbour would leave a mix that is not the accent's colour.
 * Empty clusters are dropped.
 */
export function groupClusters(clusters: Cluster[], options: Partial<Omit<PaletteOptions, "recipe">> = {}): ClusterGroup[] {
  const o = { ...DEFAULT_PALETTE_OPTIONS, ...options };
  const labOf = (c: Oklab) => toLab({ mode: "oklab", l: c.l, a: c.a, b: c.b });
  const groups: ClusterGroup[] = clusters
    .filter((c) => c.count > 0)
    .map((c) => ({ clusters: [c.index], oklab: c.oklab, count: c.count, lab: labOf(c.oklab), members: [c.oklab] }));

  for (;;) {
    let bi = -1;
    let bj = -1;
    // Look-alikes first; over the cap, the pair that drifts least, however far.
    const over = groups.length > (o.maxSwatches ?? Infinity);
    let bd = o.mergeBelow;
    for (let i = 0; i < groups.length; i++)
      for (let j = i + 1; j < groups.length; j++) {
        const d = deltaE2000(groups[i].lab!, groups[j].lab!);
        if (d < bd) {
          bd = d;
          bi = i;
          bj = j;
        }
      }
    if (bi < 0 && over) {
      bd = Infinity;
      for (let i = 0; i < groups.length; i++)
        for (let j = i + 1; j < groups.length; j++) {
          const d = drift(groups[i], groups[j]);
          if (d < bd) {
            bd = d;
            bi = i;
            bj = j;
          }
        }
    }
    if (bi < 0) break;
    const p = groups[bi];
    const q = groups[bj];
    const oklab = mean(p, q);
    groups[bi] = {
      clusters: [...p.clusters, ...q.clusters].sort((x, y) => x - y),
      oklab,
      count: p.count + q.count,
      lab: labOf(oklab),
      members: [...p.members, ...q.members],
    };
    groups.splice(bj, 1);
  }

  return groups;
}

/**
 * Turns cluster colours into a paintable palette: clusters are grouped (see
 * groupClusters: closer than 6 ΔE merge, and at most maxSwatches remain),
 * swatches are sorted dark to light, and each gets a recipe from the paint set.
 *
 * Pass clusters whose colour is the swatch target (see clusterMeans) and
 * whose count is their area.
 */
export function buildPalette(
  clusters: Cluster[],
  paintSet: PaintSet,
  options: Partial<PaletteOptions> = {},
): Swatch[] {
  const o = { ...DEFAULT_PALETTE_OPTIONS, ...options };
  const groups = groupClusters(clusters, o);
  return groups
    .sort((x, y) => x.oklab.l - y.oklab.l || x.clusters[0] - y.clusters[0])
    .map((g) => {
      const hex = oklabToRgb(g.oklab).hex.toUpperCase();
      return {
        id: g.clusters.join("+"),
        clusters: g.clusters,
        hex,
        oklab: g.oklab,
        count: g.count,
        recipe: findRecipe(hex, paintSet, o.recipe),
      };
    });
}

/**
 * Cluster copies coloured with their swatch, so a merged group of clusters
 * renders as one colour, exactly the colour the palette shows. Clusters
 * with no swatch (no pixels) keep their colour.
 */
export function withSwatchColours(clusters: Cluster[], palette: Swatch[]): Cluster[] {
  const of = new Map<number, Swatch>();
  for (const s of palette) for (const i of s.clusters) of.set(i, s);
  return clusters.map((c) => {
    const s = of.get(c.index);
    if (!s) return c;
    const { rgb, hex } = oklabToRgb(s.oklab);
    return { ...c, oklab: s.oklab, rgb, hex };
  });
}
