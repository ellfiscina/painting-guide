import type { Swatch } from "./palette";

/**
 * The palette colour under a point of the colour-block image. The blocks are
 * painted in their swatch's colour (withSwatchColours), so the pixel names
 * its swatch; the nearest swatch is taken in case a browser shifts a colour.
 * `x` and `y` are fractions of the width and height (0 to 1).
 */
export function swatchAt(
  blocks: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  x: number,
  y: number,
  palette: Pick<Swatch, "id" | "hex">[],
): string | null {
  if (!palette.length || width <= 0 || height <= 0 || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (x < 0 || x > 1 || y < 0 || y > 1) return null;
  const px = Math.min(width - 1, Math.floor(x * width));
  const py = Math.min(height - 1, Math.floor(y * height));
  const i = (py * width + px) * 4;
  const [r, g, b] = [blocks[i], blocks[i + 1], blocks[i + 2]];
  let best: string | null = null;
  let bestD = Infinity;
  for (const s of palette) {
    const n = parseInt(s.hex.slice(1), 16);
    const d = (((n >> 16) & 255) - r) ** 2 + (((n >> 8) & 255) - g) ** 2 + ((n & 255) - b) ** 2;
    if (d < bestD) {
      bestD = d;
      best = s.id;
    }
  }
  return best;
}
