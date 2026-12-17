import type { RgbaImage } from "./types";

/** Builds an RGBA image from a function of (x, y) -> [r, g, b]. */
export function makeImage(
  width: number,
  height: number,
  colour: (x: number, y: number) => [number, number, number],
): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const [r, g, b] = colour(x, y);
      const p = (y * width + x) * 4;
      data[p] = r;
      data[p + 1] = g;
      data[p + 2] = b;
      data[p + 3] = 255;
    }
  return { width, height, data };
}

/** Label map from rows of digits, e.g. ["0011", "0011"]. */
export function labelsFrom(rows: string[]) {
  const height = rows.length;
  const width = rows[0].length;
  const labels = new Uint8Array(width * height);
  rows.forEach((row, y) => [...row].forEach((c, x) => (labels[y * width + x] = Number(c))));
  return { width, height, labels };
}

export function pixel(img: RgbaImage, x: number, y: number): [number, number, number] {
  const p = (y * img.width + x) * 4;
  return [img.data[p], img.data[p + 1], img.data[p + 2]];
}
