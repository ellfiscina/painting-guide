import { imageToOklab, oklabToRgb } from "./colour";
import { createRng } from "./rng";
import type { Cluster, LabelMap, RgbaImage } from "./types";

export const MAX_SAMPLE = 20_000;
const MAX_ITERATIONS = 40;
/** Stop when no centre moves more than this (OKLab units). */
const CONVERGED = 1e-4;

export type QuantizeResult = LabelMap & { clusters: Cluster[] };

export type QuantizeOptions = {
  /**
   * How much to even out large areas against small ones, 0 to 1.
   * Plain k-means (0) spends most colours on whatever covers the most pixels,
   * so a big sky gets five blues and a small red coat gets none. With balance
   * b, each sampled pixel weighs 1 / (pixels of a similar colour)^b, so a
   * colour's pull grows with its area^(1-b) instead of its area.
   */
  balance: number;
  /**
   * Minimum OKLab distance between palette colours. Closer pairs are merged
   * and the freed colour goes to the worst-represented pixels. 0 turns it off.
   */
  minSeparation: number;
  /**
   * Scales a and b (hue and chroma) against lightness when measuring colour
   * distance. In dark areas, rust leaves and brown soil differ mostly in hue
   * by small OKLab amounts, so with 1 they share a colour. minSeparation is
   * measured in this scaled space.
   */
  chromaWeight: number;
};

export const DEFAULT_QUANTIZE_OPTIONS: QuantizeOptions = {
  balance: 0.4,
  minSeparation: 0.06,
  chromaWeight: 2,
};

/** Colour histogram bin size in OKLab, for the balance weights. */
const BIN_L = 0.04;
const BIN_AB = 0.025;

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
export function quantize(
  image: RgbaImage,
  k: number,
  seed: number,
  options: Partial<QuantizeOptions> = {},
): QuantizeResult {
  const { balance, minSeparation, chromaWeight } = { ...DEFAULT_QUANTIZE_OPTIONS, ...options };
  const { width, height } = image;
  const n = width * height;
  const { L, A, B } = imageToOklab(image.data);
  const cw = chromaWeight > 0 ? chromaWeight : 1;
  if (cw !== 1)
    for (let i = 0; i < n; i++) {
      A[i] *= cw;
      B[i] *= cw;
    }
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
  const { keys: binOf, weight } = balanceWeights(sl, sa, sb, Math.min(1, Math.max(0, balance)), cw);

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
      total += weight[i] * d2[i];
    }
    if (total <= 0) break; // fewer distinct colours than k
    let target = rng() * total;
    pick = m - 1;
    for (let i = 0; i < m; i++) {
      target -= weight[i] * d2[i];
      if (target < 0) {
        pick = i;
        break;
      }
    }
  }

  // Lloyd iterations on the sample (weighted means).
  const sumL = new Float64Array(centres);
  const sumA = new Float64Array(centres);
  const sumB = new Float64Array(centres);
  const cnt = new Float64Array(centres);
  const lloyd = () => {
    for (let iter = 0; iter < MAX_ITERATIONS; iter++) {
      sumL.fill(0);
      sumA.fill(0);
      sumB.fill(0);
      cnt.fill(0);
      for (let i = 0; i < m; i++) {
        const c = nearest(sl[i], sa[i], sb[i], cl, ca, cb, centres);
        const wi = weight[i];
        sumL[c] += wi * sl[i];
        sumA[c] += wi * sa[i];
        sumB[c] += wi * sb[i];
        cnt[c] += wi;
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
  };
  lloyd();

  const weightSum = new Map<number, number>();
  for (let i = 0; i < m; i++) weightSum.set(binOf[i], (weightSum.get(binOf[i]) ?? 0) + weight[i]);

  // Spread the palette: while two centres are near-duplicates (four almost
  // identical blacks), fold them into one and move the freed centre to the
  // worst-represented colour (the sun nobody got). If every colour is
  // already close to a centre, the duplicate is dropped instead. Stops when
  // every pair is at least minSeparation apart.
  const minSep2 = minSeparation * minSeparation;
  for (let round = 0; round < 2 * kk && centres > 1 && minSep2 > 0; round++) {
    let p = -1, q = -1, best = minSep2;
    for (let i = 0; i < centres; i++)
      for (let j = i + 1; j < centres; j++) {
        const dl = cl[i] - cl[j], da = ca[i] - ca[j], db = cb[i] - cb[j];
        const d = dl * dl + da * da + db * db;
        if (d < best) {
          best = d;
          p = i;
          q = j;
        }
      }
    if (p < 0) break;
    // Worst-represented colour, ignoring centre q (about to move): the
    // colour bin with the most weighted squared error, among bins whose mean
    // is at least minSeparation from every remaining centre. Bins, not single
    // pixels, so a stray noisy pixel does not win over a real patch.
    const binErr = new Map<number, [number, number, number, number]>(); // err, sumL, sumA, sumB (weighted)
    for (let i = 0; i < m; i++) {
      let d = Infinity;
      for (let c = 0; c < centres; c++) {
        if (c === q) continue;
        const dl = sl[i] - cl[c], da = sa[i] - ca[c], db = sb[i] - cb[c];
        const dd = dl * dl + da * da + db * db;
        if (dd < d) d = dd;
      }
      const e = binErr.get(binOf[i]) ?? [0, 0, 0, 0];
      const wi = weight[i];
      e[0] += wi * d;
      e[1] += wi * sl[i];
      e[2] += wi * sa[i];
      e[3] += wi * sb[i];
      binErr.set(binOf[i], e);
    }
    let worst: [number, number, number] | null = null;
    let worstErr = 0;
    for (const [key, [err, bl, ba, bb]] of [...binErr].sort((x, y) => x[0] - y[0])) {
      if (err <= worstErr) continue;
      const wsum = weightSum.get(key)!;
      const ml = bl / wsum, ma = ba / wsum, mb = bb / wsum;
      let far = true;
      for (let c = 0; c < centres && far; c++) {
        if (c === q) continue;
        const dl = ml - cl[c], da = ma - ca[c], db = mb - cb[c];
        if (dl * dl + da * da + db * db < minSep2) far = false;
      }
      if (far) {
        worst = [ml, ma, mb];
        worstErr = err;
      }
    }
    const wp = cnt[p], wq = cnt[q], wt = wp + wq;
    if (wt > 0) {
      cl[p] = (cl[p] * wp + cl[q] * wq) / wt;
      ca[p] = (ca[p] * wp + ca[q] * wq) / wt;
      cb[p] = (cb[p] * wp + cb[q] * wq) / wt;
    }
    if (worst) {
      [cl[q], ca[q], cb[q]] = worst;
    } else {
      // Nothing is left unrepresented: drop the duplicate, so the palette
      // has fewer colours rather than several a painter can't tell apart.
      centres--;
      cl[q] = cl[centres];
      ca[q] = ca[centres];
      cb[q] = cb[centres];
    }
    lloyd();
  }

  return assignPalette(image, { L, A, B }, cl, ca, cb, centres, cw);
}

/**
 * Assigns every pixel to its nearest palette colour and builds the label map.
 * L, A, B are the image in OKLab with a and b already multiplied by
 * chromaWeight; the palette (cl, ca, cb) is in the same scaled space.
 * Unused colours are dropped and the rest sorted dark to light.
 */
export function assignPalette(
  image: RgbaImage,
  lab: { L: ArrayLike<number>; A: ArrayLike<number>; B: ArrayLike<number> },
  cl: Float64Array, ca: Float64Array, cb: Float64Array,
  centres: number,
  chromaWeight: number,
): QuantizeResult {
  const { width, height } = image;
  const n = width * height;
  const { L, A, B } = lab;
  const cw = chromaWeight;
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
    const oklab = { l: cl[old], a: ca[old] / cw, b: cb[old] / cw };
    return { index, oklab, ...oklabToRgb(oklab), count: counts[old] };
  });
  const labels = new Uint8Array(n);
  for (let i = 0; i < n; i++) labels[i] = remap[raw[i]];
  return { width, height, labels, clusters };
}

/**
 * Per-sample weights: 1 / (samples in the same OKLab bin)^balance.
 * balance 0 gives every sample weight 1 (plain k-means).
 */
function balanceWeights(
  sl: Float64Array, sa: Float64Array, sb: Float64Array, balance: number, chromaWeight: number,
): { keys: Int32Array; weight: Float64Array } {
  const m = sl.length;
  const keys = new Int32Array(m);
  const bins = new Map<number, number>();
  for (let i = 0; i < m; i++) {
    // L is 0..1, a and b stay within about +-0.4 for sRGB; 64 bins per axis.
    const li = Math.floor(sl[i] / BIN_L) & 63;
    const ai = Math.floor(sa[i] / (BIN_AB * chromaWeight) + 32) & 63;
    const bi = Math.floor(sb[i] / (BIN_AB * chromaWeight) + 32) & 63;
    const key = (li << 12) | (ai << 6) | bi;
    keys[i] = key;
    bins.set(key, (bins.get(key) ?? 0) + 1);
  }
  const weight = new Float64Array(m);
  for (let i = 0; i < m; i++) weight[i] = balance === 0 ? 1 : Math.pow(bins.get(keys[i])!, -balance);
  return { keys, weight };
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
