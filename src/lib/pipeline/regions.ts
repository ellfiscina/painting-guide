import { oklabDist2 } from "./colour";
import type { Cluster, LabelMap, Region } from "./types";

export type CleanResult = {
  width: number;
  height: number;
  /** Cluster per pixel after filtering and merging. */
  labels: Uint8Array;
  /** Region id per pixel; indexes `regions`. */
  regionMap: Int32Array;
  regions: Region[];
};

/**
 * 3x3 majority (mode) filter. Each pixel takes the most common label in its
 * neighbourhood (clipped at the border). Ties keep the current label if it is
 * among the winners, otherwise the lowest label wins.
 */
export function majorityFilter(map: LabelMap): LabelMap {
  const { width: w, height: h, labels } = map;
  let maxLabel = 0;
  for (let i = 0; i < labels.length; i++) if (labels[i] > maxLabel) maxLabel = labels[i];
  const counts = new Uint8Array(maxLabel + 1);
  const out = new Uint8Array(labels.length);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - 1), y1 = Math.min(h - 1, y + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - 1), x1 = Math.min(w - 1, x + 1);
      for (let yy = y0; yy <= y1; yy++)
        for (let xx = x0; xx <= x1; xx++) counts[labels[yy * w + xx]]++;
      const own = labels[y * w + x];
      let max = 0;
      for (let l = 0; l <= maxLabel; l++) if (counts[l] > max) max = counts[l];
      let best = own;
      if (counts[own] !== max) {
        best = 0;
        while (counts[best] !== max) best++;
      }
      out[y * w + x] = best;
      for (let yy = y0; yy <= y1; yy++)
        for (let xx = x0; xx <= x1; xx++) counts[labels[yy * w + xx]] = 0;
    }
  }
  return { width: w, height: h, labels: out };
}

/**
 * 4-connected component labelling. Returns a component id per pixel and the
 * number of components. Ids are assigned in scan order (deterministic).
 */
export function connectedComponents(map: LabelMap): { ids: Int32Array; count: number } {
  const { width: w, height: h, labels } = map;
  const n = w * h;
  const ids = new Int32Array(n).fill(-1);
  const stack = new Int32Array(n);
  let count = 0;
  for (let start = 0; start < n; start++) {
    if (ids[start] !== -1) continue;
    const label = labels[start];
    let top = 0;
    stack[top++] = start;
    ids[start] = count;
    while (top > 0) {
      const p = stack[--top];
      const x = p % w;
      if (x > 0 && ids[p - 1] === -1 && labels[p - 1] === label) { ids[p - 1] = count; stack[top++] = p - 1; }
      if (x < w - 1 && ids[p + 1] === -1 && labels[p + 1] === label) { ids[p + 1] = count; stack[top++] = p + 1; }
      if (p >= w && ids[p - w] === -1 && labels[p - w] === label) { ids[p - w] = count; stack[top++] = p - w; }
      if (p < n - w && ids[p + w] === -1 && labels[p + w] === label) { ids[p + w] = count; stack[top++] = p + w; }
    }
    count++;
  }
  return { ids, count };
}

export type CleanOptions = {
  /**
   * A small region whose colour differs from every neighbour by more than
   * this (OKLab distance) is kept instead of merged: a sun, a lamp, a red
   * berry. Infinity turns this off.
   */
  keepDistinct: number;
  /** Kept regions still need at least this share of minAreaPercent. */
  keepMinShare: number;
};

export const DEFAULT_CLEAN_OPTIONS: CleanOptions = { keepDistinct: 0.15, keepMinShare: 0.15 };

/**
 * Turns a noisy label map into paintable regions:
 * 1. 3x3 majority filter, twice.
 * 2. 4-connected component labelling.
 * 3. Regions smaller than minAreaPercent of the image are merged, smallest
 *    first, into the neighbouring region whose cluster colour is closest in
 *    OKLab (ties: longer shared border, then lower id). A small region that
 *    stands out from all its neighbours (options.keepDistinct) is kept if it
 *    is at least keepMinShare of the minimum size.
 * 4. Components are labelled again, so same-colour neighbours that met
 *    through a merge become one region.
 */
export function cleanRegions(
  map: LabelMap,
  clusters: Cluster[],
  minAreaPercent: number,
  options: Partial<CleanOptions> = {},
): CleanResult {
  const { keepDistinct, keepMinShare } = { ...DEFAULT_CLEAN_OPTIONS, ...options };
  const { width: w, height: h } = map;
  const n = w * h;
  const filtered = majorityFilter(majorityFilter(map));
  const { ids, count } = connectedComponents(filtered);
  const minArea = Math.ceil((Math.max(0, minAreaPercent) / 100) * n);
  const keepArea = Math.max(1, Math.ceil(minArea * keepMinShare));
  const keepD2 = keepDistinct * keepDistinct;

  // Region stats and adjacency (shared border length).
  const area = new Int32Array(count);
  const cluster = new Int32Array(count);
  const neighbours: Map<number, number>[] = Array.from({ length: count }, () => new Map());
  for (let p = 0; p < n; p++) {
    const id = ids[p];
    area[id]++;
    cluster[id] = filtered.labels[p];
    const x = p % w;
    if (x < w - 1) link(neighbours, id, ids[p + 1]);
    if (p < n - w) link(neighbours, id, ids[p + w]);
  }

  // Merge small regions into their most similar neighbour, smallest first.
  const parent = new Int32Array(count);
  for (let i = 0; i < count; i++) parent[i] = i;
  const heap = new MinHeap();
  for (let i = 0; i < count; i++) if (area[i] < minArea) heap.push(area[i], i);
  while (heap.size > 0) {
    const [a, id] = heap.pop();
    if (parent[id] !== id || a !== area[id] || area[id] >= minArea) continue; // stale
    const nb = neighbours[id];
    if (nb.size === 0) continue; // the only region left
    let target = -1;
    let bestD = Infinity;
    let bestBorder = -1;
    for (const [other, border] of nb) {
      const d = oklabDist2(clusters[cluster[id]].oklab, clusters[cluster[other]].oklab);
      if (
        d < bestD - 1e-12 ||
        (Math.abs(d - bestD) <= 1e-12 && (border > bestBorder || (border === bestBorder && other < target)))
      ) {
        target = other;
        bestD = d;
        bestBorder = border;
      }
    }
    if (bestD > keepD2 && area[id] >= keepArea) continue; // stands out: keep it
    // Fold id into target.
    parent[id] = target;
    area[target] += area[id];
    const tn = neighbours[target];
    tn.delete(id);
    for (const [other, border] of nb) {
      if (other === target) continue;
      tn.set(other, (tn.get(other) ?? 0) + border);
      const on = neighbours[other];
      on.delete(id);
      on.set(target, (on.get(target) ?? 0) + border);
    }
    nb.clear();
    if (area[target] < minArea) heap.push(area[target], target);
  }

  const labels = new Uint8Array(n);
  for (let p = 0; p < n; p++) labels[p] = cluster[find(parent, ids[p])];

  const final = connectedComponents({ width: w, height: h, labels });
  return {
    width: w,
    height: h,
    labels,
    regionMap: final.ids,
    regions: describeRegions(final.ids, final.count, labels, w, h),
  };
}

function link(neighbours: Map<number, number>[], a: number, b: number) {
  if (a === b) return;
  neighbours[a].set(b, (neighbours[a].get(b) ?? 0) + 1);
  neighbours[b].set(a, (neighbours[b].get(a) ?? 0) + 1);
}

function find(parent: Int32Array, i: number): number {
  let r = i;
  while (parent[r] !== r) r = parent[r];
  while (parent[i] !== r) {
    const next = parent[i];
    parent[i] = r;
    i = next;
  }
  return r;
}

function describeRegions(
  ids: Int32Array, count: number, labels: Uint8Array, w: number, h: number,
): Region[] {
  const minX = new Int32Array(count).fill(w);
  const minY = new Int32Array(count).fill(h);
  const maxX = new Int32Array(count).fill(-1);
  const maxY = new Int32Array(count).fill(-1);
  const sumX = new Float64Array(count);
  const sumY = new Float64Array(count);
  const area = new Int32Array(count);
  const cluster = new Int32Array(count);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      const id = ids[p];
      area[id]++;
      cluster[id] = labels[p];
      sumX[id] += x + 0.5;
      sumY[id] += y + 0.5;
      if (x < minX[id]) minX[id] = x;
      if (x > maxX[id]) maxX[id] = x;
      if (y < minY[id]) minY[id] = y;
      if (y > maxY[id]) maxY[id] = y;
    }
  }
  return Array.from({ length: count }, (_, id) => ({
    id,
    cluster: cluster[id],
    area: area[id],
    bbox: { x: minX[id], y: minY[id], width: maxX[id] - minX[id] + 1, height: maxY[id] - minY[id] + 1 },
    centroid: { x: sumX[id] / area[id], y: sumY[id] / area[id] },
  }));
}

/** Binary min-heap of [key, value], ties broken by value (deterministic). */
class MinHeap {
  private keys: number[] = [];
  private vals: number[] = [];
  get size() {
    return this.keys.length;
  }
  push(key: number, val: number) {
    this.keys.push(key);
    this.vals.push(val);
    let i = this.keys.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this.less(i, p)) break;
      this.swap(i, p);
      i = p;
    }
  }
  pop(): [number, number] {
    const top: [number, number] = [this.keys[0], this.vals[0]];
    const lastK = this.keys.pop()!;
    const lastV = this.vals.pop()!;
    if (this.keys.length > 0) {
      this.keys[0] = lastK;
      this.vals[0] = lastV;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < this.keys.length && this.less(l, m)) m = l;
        if (r < this.keys.length && this.less(r, m)) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return top;
  }
  private less(i: number, j: number) {
    return this.keys[i] < this.keys[j] || (this.keys[i] === this.keys[j] && this.vals[i] < this.vals[j]);
  }
  private swap(i: number, j: number) {
    [this.keys[i], this.keys[j]] = [this.keys[j], this.keys[i]];
    [this.vals[i], this.vals[j]] = [this.vals[j], this.vals[i]];
  }
}
