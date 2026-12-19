import { blurImage } from "./blur";
import type { RgbaImage } from "./types";

/**
 * Kuwahara filter: edge-preserving smoothing. For each pixel, looks at the four
 * (radius+1)x(radius+1) quadrants that share the pixel as a corner and outputs
 * the mean colour of the quadrant with the lowest variance. Flat areas get
 * flatter; edges stay sharp because the quadrant straddling an edge has high
 * variance and loses.
 *
 * Uses summed-area tables, so the cost per pixel does not depend on radius.
 * Quadrants are clipped at the image border. Alpha is set to 255.
 */
export function kuwahara(image: RgbaImage, radius: number): RgbaImage {
  const { width: w, height: h, data } = image;
  const r = Math.max(0, Math.round(radius));
  const out = new Uint8ClampedArray(w * h * 4);
  if (r === 0) {
    out.set(data);
    for (let i = 3; i < out.length; i += 4) out[i] = 255;
    return { width: w, height: h, data: out };
  }

  // Summed-area tables with a zero row/column: index (y+1)*(w+1)+(x+1).
  const sw = w + 1;
  const size = sw * (h + 1);
  const sr = new Float64Array(size);
  const sg = new Float64Array(size);
  const sb = new Float64Array(size);
  const sq = new Float64Array(size); // r²+g²+b²
  for (let y = 0; y < h; y++) {
    let rr = 0, rg = 0, rb = 0, rq = 0;
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4;
      const cr = data[p], cg = data[p + 1], cb = data[p + 2];
      rr += cr;
      rg += cg;
      rb += cb;
      rq += cr * cr + cg * cg + cb * cb;
      const s = (y + 1) * sw + x + 1;
      const above = s - sw;
      sr[s] = sr[above] + rr;
      sg[s] = sg[above] + rg;
      sb[s] = sb[above] + rb;
      sq[s] = sq[above] + rq;
    }
  }

  // Sum over inclusive pixel rect [x0..x1] x [y0..y1].
  const rect = (t: Float64Array, x0: number, y0: number, x1: number, y1: number) =>
    t[(y1 + 1) * sw + x1 + 1] - t[y0 * sw + x1 + 1] - t[(y1 + 1) * sw + x0] + t[y0 * sw + x0];

  for (let y = 0; y < h; y++) {
    const yTop = Math.max(0, y - r);
    const yBot = Math.min(h - 1, y + r);
    for (let x = 0; x < w; x++) {
      const xL = Math.max(0, x - r);
      const xR = Math.min(w - 1, x + r);
      let best = Infinity;
      let mr = 0, mg = 0, mb = 0;
      // Quadrants: top-left, top-right, bottom-left, bottom-right.
      for (let q = 0; q < 4; q++) {
        const x0 = q & 1 ? x : xL;
        const x1 = q & 1 ? xR : x;
        const y0 = q & 2 ? y : yTop;
        const y1 = q & 2 ? yBot : y;
        const n = (x1 - x0 + 1) * (y1 - y0 + 1);
        const tr = rect(sr, x0, y0, x1, y1);
        const tg = rect(sg, x0, y0, x1, y1);
        const tb = rect(sb, x0, y0, x1, y1);
        const tq = rect(sq, x0, y0, x1, y1);
        // Sum of per-channel variances.
        const variance = tq / n - (tr * tr + tg * tg + tb * tb) / (n * n);
        if (variance < best - 1e-9) {
          best = variance;
          mr = tr / n;
          mg = tg / n;
          mb = tb / n;
        }
      }
      const o = (y * w + x) * 4;
      out[o] = mr;
      out[o + 1] = mg;
      out[o + 2] = mb;
      out[o + 3] = 255;
    }
  }
  return { width: w, height: h, data: out };
}

/** Blur applied after the Kuwahara filter for the colour blocks, in px. */
export const BLOCK_BLUR = 1;

/**
 * Smoothing for the colour blocks: a Kuwahara filter, then a light blur.
 * The Kuwahara filter alone leaves square, stair-stepped edges (its windows
 * are squares); the blur rounds them, so the clustered shapes follow the
 * forms in the photo, like brush strokes.
 */
export function smoothForBlocks(image: RgbaImage, radius: number, blur: number = BLOCK_BLUR): RgbaImage {
  const k = kuwahara(image, radius);
  return blur > 0 ? blurImage(k, blur) : k;
}
