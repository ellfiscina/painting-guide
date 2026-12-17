import type { Cluster, RgbaImage } from "./types";
import type { ClusterValue } from "./values";

/** Paints each pixel with its cluster colour. */
export function renderClusters(
  labels: Uint8Array,
  width: number,
  height: number,
  clusters: Cluster[],
): RgbaImage {
  return paint(labels, width, height, clusters.map((c) => c.rgb));
}

export const VALUE_GREYS = { dark: 58, mid: 140, light: 214, highlight: 255 } as const;

/** Value map: dark / mid / light in greys, highlights in white. */
export function renderValues(
  labels: Uint8Array,
  width: number,
  height: number,
  values: ClusterValue[],
): RgbaImage {
  const colours = values.map((v) => {
    const g = v.highlight ? VALUE_GREYS.highlight : VALUE_GREYS[v.band];
    return [g, g, g] as [number, number, number];
  });
  return paint(labels, width, height, colours);
}

function paint(
  labels: Uint8Array,
  width: number,
  height: number,
  colours: [number, number, number][],
): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < labels.length; i++) {
    const c = colours[labels[i]];
    data[i * 4] = c[0];
    data[i * 4 + 1] = c[1];
    data[i * 4 + 2] = c[2];
    data[i * 4 + 3] = 255;
  }
  return { width, height, data };
}

/** Cluster copies with counts taken from a label map (e.g. after clean-up). */
export function recount(clusters: Cluster[], labels: Uint8Array): Cluster[] {
  const counts = new Uint32Array(clusters.length);
  for (let i = 0; i < labels.length; i++) counts[labels[i]]++;
  return clusters.map((c) => ({ ...c, count: counts[c.index] }));
}
