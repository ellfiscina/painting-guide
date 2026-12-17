import { imageToOklab } from "./colour";
import { assignPalette, type QuantizeResult } from "./quantize";
import type { RgbaImage } from "./types";

export type MeanShiftOptions = {
  /**
   * Kernel radius in OKLab (a and b scaled by chromaWeight). Smaller finds
   * more, finer colours; larger merges them. About 0.06-0.12 is useful.
   */
  bandwidth: number;
  /** Same meaning as in quantize: hue/chroma weight against lightness. */
  chromaWeight: number;
  /** Colours covering less than this share of the image are dropped. */
  minShare: number;
  /** At most this many colours, the largest kept. */
  maxColours: number;
};

export const DEFAULT_MEANSHIFT_OPTIONS: MeanShiftOptions = {
  bandwidth: 0.08,
  chromaWeight: 2,
  minShare: 0.0005,
  maxColours: 16,
};

const MAX_ITERATIONS = 40;
const BINS_PER_BANDWIDTH = 4;
/**
 * The dense histogram grid grows with 1/bandwidth³ (106 MB at 0.02 with 4
 * bins per bandwidth). Past this many cells, bins get coarser instead.
 */
export const MAX_GRID_CELLS = 2_000_000;

/**
 * Finds the palette as the peaks of the colour distribution (mean-shift with
 * a flat kernel), then assigns every pixel to its nearest peak. Unlike
 * k-means it picks the number of colours itself, and a small colour that
 * stands apart (a sun, a red berry) forms its own peak instead of being
 * absorbed by a large area.
 *
 * Runs in colour space only, on a 3D histogram (bins of bandwidth / 4,
 * coarser at small bandwidths so the grid stays under MAX_GRID_CELLS), so
 * the cost depends on the number of distinct colours, not pixels. Fully
 * deterministic: no random numbers.
 */
export function meanShift(
  image: RgbaImage,
  options: Partial<MeanShiftOptions> = {},
): QuantizeResult {
  const o = { ...DEFAULT_MEANSHIFT_OPTIONS, ...options };
  const cw = o.chromaWeight > 0 ? o.chromaWeight : 1;
  const h = Math.max(0.01, o.bandwidth);
  const n = image.width * image.height;
  const { L, A, B } = imageToOklab(image.data);
  for (let i = 0; i < n; i++) {
    A[i] *= cw;
    B[i] *= cw;
  }

  // Histogram on a dense grid. L in 0..1, scaled a and b within +-0.4 * cw.
  let bins = BINS_PER_BANDWIDTH;
  const dims = (bins: number) => {
    const s = h / bins;
    const off = Math.ceil((0.45 * cw) / s);
    return { s, off, nl: Math.ceil(1.01 / s) + 1, na: 2 * off + 1, nb: 2 * off + 1 };
  };
  while (bins > 1) {
    const d = dims(bins);
    if (d.nl * d.na * d.nb <= MAX_GRID_CELLS) break;
    bins--;
  }
  const { s, off, nl, na, nb } = dims(bins);
  const cell = (l: number, a: number, b: number) => {
    const li = Math.min(nl - 1, Math.max(0, Math.floor(l / s)));
    const ai = Math.min(na - 1, Math.max(0, Math.floor(a / s) + off));
    const bi = Math.min(nb - 1, Math.max(0, Math.floor(b / s) + off));
    return (li * na + ai) * nb + bi;
  };
  const grid = new Int32Array(nl * na * nb).fill(-1);
  const binCell: number[] = [];
  const cnt: number[] = [], sl: number[] = [], sa: number[] = [], sb: number[] = [];
  for (let i = 0; i < n; i++) {
    const c = cell(L[i], A[i], B[i]);
    let k = grid[c];
    if (k < 0) {
      k = grid[c] = cnt.length;
      binCell.push(c);
      cnt.push(0);
      sl.push(0);
      sa.push(0);
      sb.push(0);
    }
    cnt[k]++;
    sl[k] += L[i];
    sa[k] += A[i];
    sb[k] += B[i];
  }
  const m = cnt.length;
  const ml = new Float64Array(m), ma = new Float64Array(m), mb = new Float64Array(m);
  for (let k = 0; k < m; k++) {
    ml[k] = sl[k] / cnt[k];
    ma[k] = sa[k] / cnt[k];
    mb[k] = sb[k] / cnt[k];
  }

  // Shift each bin to its peak. Bins are visited largest first; a walk that
  // enters a cell whose bin already found its peak takes that peak.
  const r = bins;
  const h2 = h * h;
  const peakOf = new Int32Array(m).fill(-1);
  const peaks: { l: number; a: number; b: number }[] = [];
  const order = Array.from({ length: m }, (_, k) => k).sort((x, y) => cnt[y] - cnt[x] || x - y);
  for (const start of order) {
    if (peakOf[start] >= 0) continue;
    let pl = ml[start], pa = ma[start], pb = mb[start];
    const path = [start];
    let found = -1;
    for (let iter = 0; iter < MAX_ITERATIONS; iter++) {
      const ci = Math.floor(pl / s), ai = Math.floor(pa / s) + off, bi = Math.floor(pb / s) + off;
      let w = 0, nlv = 0, nav = 0, nbv = 0;
      for (let x = Math.max(0, ci - r); x <= Math.min(nl - 1, ci + r); x++)
        for (let y = Math.max(0, ai - r); y <= Math.min(na - 1, ai + r); y++)
          for (let z = Math.max(0, bi - r); z <= Math.min(nb - 1, bi + r); z++) {
            const k = grid[(x * na + y) * nb + z];
            if (k < 0) continue;
            const dl = ml[k] - pl, da = ma[k] - pa, db = mb[k] - pb;
            if (dl * dl + da * da + db * db > h2) continue;
            w += cnt[k];
            nlv += sl[k];
            nav += sa[k];
            nbv += sb[k];
          }
      if (w === 0) break;
      nlv /= w;
      nav /= w;
      nbv /= w;
      const moved = Math.hypot(nlv - pl, nav - pa, nbv - pb);
      pl = nlv;
      pa = nav;
      pb = nbv;
      const k = grid[cell(pl, pa, pb)];
      if (k >= 0 && k !== start) {
        if (peakOf[k] >= 0) {
          found = peakOf[k];
          break;
        }
        path.push(k);
      }
      if (moved < 1e-4) break;
    }
    if (found < 0) {
      // Join an existing peak within half a bandwidth, or start a new one.
      for (let p = 0; p < peaks.length && found < 0; p++) {
        const q = peaks[p];
        if ((q.l - pl) ** 2 + (q.a - pa) ** 2 + (q.b - pb) ** 2 < h2 / 4) found = p;
      }
      if (found < 0) {
        found = peaks.length;
        peaks.push({ l: pl, a: pa, b: pb });
      }
    }
    for (const k of path) if (peakOf[k] < 0) peakOf[k] = found;
  }

  // Peak sizes from the bins that climbed to them; keep the meaningful ones.
  const mass = new Float64Array(peaks.length);
  for (let k = 0; k < m; k++) mass[peakOf[k]] += cnt[k];
  const keep = peaks
    .map((_, p) => p)
    .filter((p) => mass[p] >= o.minShare * n)
    .sort((x, y) => mass[y] - mass[x] || x - y)
    .slice(0, Math.max(1, Math.min(255, Math.round(o.maxColours))));
  const cl = new Float64Array(keep.length), ca = new Float64Array(keep.length), cb = new Float64Array(keep.length);
  keep.forEach((p, i) => {
    cl[i] = peaks[p].l;
    ca[i] = peaks[p].a;
    cb[i] = peaks[p].b;
  });
  return assignPalette(image, { L, A, B }, cl, ca, cb, keep.length, cw);
}
