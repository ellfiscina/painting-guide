import type { RgbaImage } from "./types";

/**
 * Shrinks an image by a whole factor: each output pixel is the mean of an
 * f x f box (boxes on the right and bottom edges may be partial). Box
 * averaging, unlike point sampling, does not alias fine texture.
 */
export function shrink(image: RgbaImage, factor: number): RgbaImage {
  const f = Math.max(1, Math.round(factor));
  const { width: w, height: h, data } = image;
  const ow = Math.ceil(w / f), oh = Math.ceil(h / f);
  const out = new Uint8ClampedArray(ow * oh * 4);
  for (let oy = 0; oy < oh; oy++)
    for (let ox = 0; ox < ow; ox++) {
      const x1 = Math.min(w, (ox + 1) * f), y1 = Math.min(h, (oy + 1) * f);
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let y = oy * f; y < y1; y++)
        for (let x = ox * f; x < x1; x++) {
          const p = (y * w + x) * 4;
          r += data[p];
          g += data[p + 1];
          b += data[p + 2];
          a += data[p + 3];
          n++;
        }
      const q = (oy * ow + ox) * 4;
      out[q] = r / n;
      out[q + 1] = g / n;
      out[q + 2] = b / n;
      out[q + 3] = a / n;
    }
  return { width: ow, height: oh, data: out };
}

/**
 * Enlarges an image made by shrink(source, factor) back to width x height
 * with bilinear interpolation, each small pixel standing at the centre of
 * its box, edges clamped.
 */
export function enlarge(image: RgbaImage, factor: number, width: number, height: number): RgbaImage {
  const f = Math.max(1, Math.round(factor));
  const { width: sw, height: sh, data } = image;
  const out = new Uint8ClampedArray(width * height * 4);
  const clampX = (v: number) => (v < 0 ? 0 : v > sw - 1 ? sw - 1 : v);
  const clampY = (v: number) => (v < 0 ? 0 : v > sh - 1 ? sh - 1 : v);
  for (let y = 0; y < height; y++) {
    const fy = clampY((y + 0.5) / f - 0.5);
    const y0 = Math.floor(fy), y1 = Math.min(sh - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < width; x++) {
      const fx = clampX((x + 0.5) / f - 0.5);
      const x0 = Math.floor(fx), x1 = Math.min(sw - 1, x0 + 1), tx = fx - x0;
      const p00 = (y0 * sw + x0) * 4, p01 = (y0 * sw + x1) * 4, p10 = (y1 * sw + x0) * 4, p11 = (y1 * sw + x1) * 4;
      const q = (y * width + x) * 4;
      for (let c = 0; c < 4; c++) {
        const top = data[p00 + c] + (data[p01 + c] - data[p00 + c]) * tx;
        const bottom = data[p10 + c] + (data[p11 + c] - data[p10 + c]) * tx;
        out[q + c] = top + (bottom - top) * ty;
      }
    }
  }
  return { width, height, data: out };
}
