import { imageToOklab } from "./colour";
import type { RgbaImage } from "./types";

export type SlicOptions = {
  /** Approximate superpixel width in pixels (grid step S). */
  size: number;
  /**
   * How much position counts against colour. Higher gives rounder, more
   * regular cells; lower lets cells follow colour edges. In OKLab units
   * per S pixels; about 0.02-0.1.
   */
  compactness: number;
  /** Hue/chroma weight against lightness, as in quantize. */
  chromaWeight: number;
  iterations: number;
};

export const DEFAULT_SLIC_OPTIONS: SlicOptions = {
  size: 12,
  compactness: 0.04,
  chromaWeight: 2,
  iterations: 10,
};

export type SlicResult = {
  /** Every pixel painted with its superpixel's mean colour. */
  image: RgbaImage;
  /** Superpixel id per pixel. */
  labels: Int32Array;
  count: number;
};

/**
 * SLIC superpixels (Achanta et al. 2012) in OKLab: k-means on colour plus
 * position, with each centre only searching a 2S x 2S window. Centres start
 * on a regular grid, nudged to the lowest-gradient pixel in their 3x3
 * neighbourhood. Deterministic. An alternative to Kuwahara smoothing: the
 * returned image is flat within each cell, so quantize sees clean areas.
 */
export function slic(input: RgbaImage, options: Partial<SlicOptions> = {}): SlicResult {
  const o = { ...DEFAULT_SLIC_OPTIONS, ...options };
  const { width: w, height: h, data } = input;
  const n = w * h;
  const S = Math.max(2, Math.round(o.size));
  const cw = o.chromaWeight > 0 ? o.chromaWeight : 1;
  const { L, A, B } = imageToOklab(data);
  for (let i = 0; i < n; i++) {
    A[i] *= cw;
    B[i] *= cw;
  }
  const colourD2 = (i: number, j: number) =>
    (L[i] - L[j]) ** 2 + (A[i] - A[j]) ** 2 + (B[i] - B[j]) ** 2;

  // Seed centres on a grid, moved to the lowest gradient nearby.
  const cx: number[] = [], cy: number[] = [], cl: number[] = [], ca: number[] = [], cb: number[] = [];
  for (let y = Math.floor(S / 2); y < h; y += S)
    for (let x = Math.floor(S / 2); x < w; x += S) {
      let best = y * w + x, bestG = Infinity;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const px = x + dx, py = y + dy;
          if (px < 1 || py < 1 || px >= w - 1 || py >= h - 1) continue;
          const p = py * w + px;
          const g = colourD2(p + 1, p - 1) + colourD2(p + w, p - w);
          if (g < bestG) {
            bestG = g;
            best = p;
          }
        }
      cx.push(best % w);
      cy.push(Math.floor(best / w));
      cl.push(L[best]);
      ca.push(A[best]);
      cb.push(B[best]);
    }
  const k = cx.length;
  const labels = new Int32Array(n).fill(-1);
  const dist = new Float64Array(n);
  const spatial = (o.compactness / S) ** 2;

  for (let iter = 0; iter < o.iterations; iter++) {
    dist.fill(Infinity);
    for (let c = 0; c < k; c++) {
      const x0 = Math.max(0, Math.floor(cx[c] - S)), x1 = Math.min(w - 1, Math.ceil(cx[c] + S));
      const y0 = Math.max(0, Math.floor(cy[c] - S)), y1 = Math.min(h - 1, Math.ceil(cy[c] + S));
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const p = y * w + x;
          const d =
            (L[p] - cl[c]) ** 2 + (A[p] - ca[c]) ** 2 + (B[p] - cb[c]) ** 2 +
            spatial * ((x - cx[c]) ** 2 + (y - cy[c]) ** 2);
          if (d < dist[p]) {
            dist[p] = d;
            labels[p] = c;
          }
        }
    }
    const sx = new Float64Array(k), sy = new Float64Array(k), sl = new Float64Array(k);
    const sa = new Float64Array(k), sb = new Float64Array(k), cnt = new Float64Array(k);
    for (let p = 0; p < n; p++) {
      const c = labels[p];
      if (c < 0) continue;
      sx[c] += p % w;
      sy[c] += Math.floor(p / w);
      sl[c] += L[p];
      sa[c] += A[p];
      sb[c] += B[p];
      cnt[c]++;
    }
    for (let c = 0; c < k; c++) {
      if (cnt[c] === 0) continue;
      cx[c] = sx[c] / cnt[c];
      cy[c] = sy[c] / cnt[c];
      cl[c] = sl[c] / cnt[c];
      ca[c] = sa[c] / cnt[c];
      cb[c] = sb[c] / cnt[c];
    }
  }
  // Any pixel no window reached (not expected) joins its left/upper neighbour.
  for (let p = 0; p < n; p++) if (labels[p] < 0) labels[p] = p > 0 ? labels[p - 1] : 0;

  // Paint each cell with its mean RGB.
  const sum = new Float64Array(k * 3), cnt = new Uint32Array(k);
  for (let p = 0; p < n; p++) {
    const c = labels[p];
    sum[c * 3] += data[p * 4];
    sum[c * 3 + 1] += data[p * 4 + 1];
    sum[c * 3 + 2] += data[p * 4 + 2];
    cnt[c]++;
  }
  const out = new Uint8ClampedArray(n * 4);
  for (let p = 0; p < n; p++) {
    const c = labels[p];
    out[p * 4] = Math.round(sum[c * 3] / cnt[c]);
    out[p * 4 + 1] = Math.round(sum[c * 3 + 1] / cnt[c]);
    out[p * 4 + 2] = Math.round(sum[c * 3 + 2] / cnt[c]);
    out[p * 4 + 3] = 255;
  }
  return { image: { width: w, height: h, data: out }, labels, count: k };
}
