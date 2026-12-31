import { oklabDist2, rgbToOklab } from "./colour";
import type { Oklab } from "./types";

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
 * The colour of a small round spot of a photo, as #RRGGBB: the pixel
 * most like all the others (their medoid in OKLab). One pixel can be noise.
 * An average would mix the two sides of an edge into a colour that is in
 * neither; this is always a colour in the photo, from the side that fills
 * most of the spot.
 */
export function sampleColour(
  data: Uint8ClampedArray, width: number, height: number, x: number, y: number,
  radius = sampleRadius(width, height),
): string {
  const { px, py } = pixelAt(width, height, x, y);
  const spot: { at: number; lab: Oklab }[] = [];
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const qx = px + dx;
      const qy = py + dy;
      if (dx * dx + dy * dy > radius * radius || qx < 0 || qy < 0 || qx >= width || qy >= height) continue;
      const i = (qy * width + qx) * 4;
      spot.push({ at: i, lab: rgbToOklab(data[i], data[i + 1], data[i + 2]) });
    }
  }
  let best = spot[0];
  let least = Infinity;
  for (const p of spot) {
    let sum = 0;
    for (const q of spot) sum += Math.sqrt(oklabDist2(p.lab, q.lab));
    if (sum < least) {
      least = sum;
      best = p;
    }
  }
  const rgb = data.subarray(best.at, best.at + 3);
  return `#${Array.from(rgb, (v) => v.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}
