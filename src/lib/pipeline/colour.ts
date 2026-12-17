import { clampRgb, converter, formatHex } from "culori";
import type { Oklab } from "./types";

const toOklab = converter("oklab");
const toRgb = converter("rgb");

/** sRGB bytes -> OKLab. */
export function rgbToOklab(r: number, g: number, b: number): Oklab {
  const c = toOklab({ mode: "rgb", r: r / 255, g: g / 255, b: b / 255 });
  return { l: c.l, a: c.a, b: c.b };
}

/** OKLab -> sRGB bytes (gamut-clamped) and hex. */
export function oklabToRgb(lab: Oklab): { rgb: [number, number, number]; hex: string } {
  const c = clampRgb(toRgb({ mode: "oklab", l: lab.l, a: lab.a, b: lab.b }));
  const rgb: [number, number, number] = [
    Math.round(c.r * 255),
    Math.round(c.g * 255),
    Math.round(c.b * 255),
  ];
  return { rgb, hex: formatHex(c) };
}

/** Squared Euclidean distance in OKLab. */
export function oklabDist2(p: Oklab, q: Oklab): number {
  const dl = p.l - q.l;
  const da = p.a - q.a;
  const db = p.b - q.b;
  return dl * dl + da * da + db * db;
}

/**
 * Converts every pixel to OKLab. Conversions are cached per distinct RGB
 * value, which matters after smoothing (few distinct colours, many pixels).
 * Returns three parallel Float32Arrays.
 */
export function imageToOklab(data: Uint8ClampedArray): {
  L: Float32Array;
  A: Float32Array;
  B: Float32Array;
} {
  const n = data.length >> 2;
  const L = new Float32Array(n);
  const A = new Float32Array(n);
  const B = new Float32Array(n);
  const cache = new Map<number, Oklab>();
  for (let i = 0; i < n; i++) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    const key = (r << 16) | (g << 8) | b;
    let lab = cache.get(key);
    if (!lab) {
      lab = rgbToOklab(r, g, b);
      cache.set(key, lab);
    }
    L[i] = lab.l;
    A[i] = lab.a;
    B[i] = lab.b;
  }
  return { L, A, B };
}
