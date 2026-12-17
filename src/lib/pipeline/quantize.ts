import { imageToOklab, oklabToRgb } from "./colour";
import { createRng } from "./rng";
import type { Cluster, LabelMap, RgbaImage } from "./types";

export const MAX_SAMPLE = 20_000;
const MAX_ITERATIONS = 40;
/** Stop when no centre moves more than this (OKLab units). */
const CONVERGED = 1e-4;

export type QuantizeResult = LabelMap & { clusters: Cluster[] };

/**
 * Reduces an image to k colours with k-means in OKLab.
 *
 * - k-means++ initialisation and sampling use a seeded RNG (deterministic).
 * - Clustering runs on a random sample of up to 20,000 pixels; every pixel is
 *   then assigned to its nearest centre.
 * - Clusters are returned sorted dark to light, so label 0 is the darkest.
 *   Clusters with no pixels are dropped, so there can be fewer than k
 *   (e.g. a photo with fewer than k distinct colours).
 */
export function quantize(image: RgbaImage, k: number, seed: number): QuantizeResult {
  const { width, height } = image;
  const n = width * height;
  const { L, A, B } = imageToOklab(image.data);
  const rng = createRng(seed);

  // Sample: partial Fisher-Yates over pixel indices.
  const sampleSize = Math.min(MAX_SAMPLE, n);
  let sample: Uint32Array;
  if (sampleSize === n) {
    sample = new Uint32Array(n);
    for (let i = 0; i < n; i++) sample[i] = i;
  } else {
    const idx = new Uint32Array(n);
    for (let i = 0; i < n; i++) idx[i] = i;
    for (let i = 0; i < sampleSize; i++) {
      const j = i + Math.floor(rng() * (n - i));
      const t = idx[i];
      idx[i] = idx[j];
      idx[j] = t;
    }
    sample = idx.slice(0, sampleSize);
  }
  const m = sample.length;
  const sl = new Float64Array(m);
  const sa = new Float64Array(m);
  const sb = new Float64Array(m);
  for (let i = 0; i < m; i++) {
    sl[i] = L[sample[i]];
    sa[i] = A[sample[i]];
    sb[i] = B[sample[i]];
  }

  const kk = Math.max(1, Math.min(Math.round(k), m, 255));
  const cl = new Float64Array(kk);
  const ca = new Float64Array(kk);
  const cb = new Float64Array(kk);

  // k-means++ initialisation.
  const d2 = new Float64Array(m).fill(Infinity);
  let centres = 0;
  let pick = Math.floor(rng() * m);
  while (centres < kk) {
    cl[centres] = sl[pick];
    ca[centres] = sa[pick];
    cb[centres] = sb[pick];
    centres++;
    if (centres === kk) break;
    let total = 0;
    const c = centres - 1;
    for (let i = 0; i < m; i++) {
      const dl = sl[i] - cl[c], da = sa[i] - ca[c], db = sb[i] - cb[c];
      const d = dl * dl + da * da + db * db;
      if (d < d2[i]) d2[i] = d;
      total += d2[i];
    }
    if (total <= 0) break; // fewer distinct colours than k
    let target = rng() * total;
    pick = m - 1;
    for (let i = 0; i < m; i++) {
      target -= d2[i];
      if (target < 0) {
        pick = i;
        break;
      }
    }
  }

  // Lloyd iterations on the sample.
  const assign = new Uint8Array(m);
  const sumL = new Float64Array(centres);
  const sumA = new Float64Array(centres);
  const sumB = new Float64Array(centres);
  const cnt = new Uint32Array(centres);
  for (let iter = 0; iter < MAX_ITERATIONS; iter++) {
    sumL.fill(0);
    sumA.fill(0);
    sumB.fill(0);
    cnt.fill(0);
    for (let i = 0; i < m; i++) {
      const c = nearest(sl[i], sa[i], sb[i], cl, ca, cb, centres);
      assign[i] = c;
      sumL[c] += sl[i];
      sumA[c] += sa[i];
      sumB[c] += sb[i];
      cnt[c]++;
    }
    let moved = 0;
    for (let c = 0; c < centres; c++) {
      if (cnt[c] === 0) continue; // keep an empty centre where it is
      const nl = sumL[c] / cnt[c], na = sumA[c] / cnt[c], nb = sumB[c] / cnt[c];
      moved = Math.max(moved, Math.hypot(nl - cl[c], na - ca[c], nb - cb[c]));
      cl[c] = nl;
      ca[c] = na;
      cb[c] = nb;
    }
    if (moved < CONVERGED) break;
  }

  // Assign every pixel, caching by colour (smoothed images repeat colours a lot).
  const raw = new Uint8Array(n);
  const counts = new Uint32Array(centres);
  const cache = new Map<number, number>();
  const data = image.data;
  for (let i = 0; i < n; i++) {
    const key = (data[i * 4] << 16) | (data[i * 4 + 1] << 8) | data[i * 4 + 2];
    let c = cache.get(key);
    if (c === undefined) {
      c = nearest(L[i], A[i], B[i], cl, ca, cb, centres);
      cache.set(key, c);
    }
    raw[i] = c;
    counts[c]++;
  }

  // Sort used clusters dark to light (ties by a, b, then old index) and relabel.
  const order = Array.from({ length: centres }, (_, i) => i)
    .filter((i) => counts[i] > 0)
    .sort((p, q) => cl[p] - cl[q] || ca[p] - ca[q] || cb[p] - cb[q] || p - q);
  const remap = new Uint8Array(centres);
  const clusters: Cluster[] = order.map((old, index) => {
    remap[old] = index;
    const oklab = { l: cl[old], a: ca[old], b: cb[old] };
    return { index, oklab, ...oklabToRgb(oklab), count: counts[old] };
  });
  const labels = new Uint8Array(n);
  for (let i = 0; i < n; i++) labels[i] = remap[raw[i]];
  return { width, height, labels, clusters };
}

function nearest(
  l: number, a: number, b: number,
  cl: Float64Array, ca: Float64Array, cb: Float64Array, k: number,
): number {
  let best = 0;
  let bestD = Infinity;
  for (let c = 0; c < k; c++) {
    const dl = l - cl[c], da = a - ca[c], db = b - cb[c];
    const d = dl * dl + da * da + db * db;
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}
