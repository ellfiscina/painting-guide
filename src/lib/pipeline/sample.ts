import { oklabToRgb, rgbToOklab } from "./colour";

/** Radius in image px of the round spot the eyedropper reads: 3 at 600 px, never under 1. */
export function sampleRadius(width: number, height: number): number {
  return Math.max(1, Math.round(Math.max(width, height) / 200));
}

/** The pixel under a point given as fractions of the image; points past an edge give the edge pixel. */
export function pixelAt(width: number, height: number, x: number, y: number): { px: number; py: number } {
  const at = (f: number, n: number) => Math.min(n - 1, Math.max(0, Math.floor(f * n)));
  return { px: at(x, width), py: at(y, height) };
}

/**
 * The colour of a small round spot of a photo, as #RRGGBB: the median of its
 * pixels in OKLab, channel by channel. One pixel can be noise. An average
 * would mix the two sides of an edge into a colour that is in neither; the
 * median stays with the side that fills most of the spot.
 */
export function sampleColour(
  data: Uint8ClampedArray, width: number, height: number, x: number, y: number,
  radius = sampleRadius(width, height),
): string {
  const { px, py } = pixelAt(width, height, x, y);
  const L: number[] = [];
  const A: number[] = [];
  const B: number[] = [];
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const qx = px + dx;
      const qy = py + dy;
      if (dx * dx + dy * dy > radius * radius || qx < 0 || qy < 0 || qx >= width || qy >= height) continue;
      const i = (qy * width + qx) * 4;
      const c = rgbToOklab(data[i], data[i + 1], data[i + 2]);
      L.push(c.l);
      A.push(c.a);
      B.push(c.b);
    }
  }
  return oklabToRgb({ l: median(L), a: median(A), b: median(B) }).hex.toUpperCase();
}

function median(v: number[]): number {
  v.sort((p, q) => p - q);
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}
