import { Color, mix } from "spectral.js";

export type MixPart<P = { hex: string }> = { paint: P; amount: number };

const colours = new Map<string, Color>();

/** spectral.js colour for a hex, memoised (Color caches its KS curve). */
export function spectralColour(hex: string): Color {
  const key = hex.toUpperCase();
  let c = colours.get(key);
  if (!c) {
    c = new Color(key);
    colours.set(key, c);
  }
  return c;
}

/**
 * How strongly dark paints pull a mix, from 0 (spectral.js as shipped) to 1
 * (plain single-constant Kubelka-Munk, concentration = volume).
 *
 * spectral.js weights each paint by its luminance, so dark paints barely
 * count: 1 white + 1 black comes out as a light grey (L* 67), while real
 * black or ultramarine dominates a mix. Plain Kubelka-Munk overshoots the
 * other way (L* 18). 0.5 gives L* 38 for 1:1 white:black and L* 63 for 6:1,
 * close to what painters see. Calibrate this against real mixes.
 */
export const STRENGTH_GAMMA = 0.5;

/**
 * Mixes paints by volume with spectral.js (Kubelka-Munk) and returns the
 * spectral Color.
 *
 * spectral.js gives each colour the concentration factor² × luminance. Here
 * the factor is chosen so concentration = amount × luminance^(1 - γ): linear
 * in volume (2 parts is twice the pigment of 1), with dark paints stronger
 * than spectral.js alone makes them (see STRENGTH_GAMMA).
 */
export function mixColour(parts: MixPart[]): Color {
  const used = parts.filter((p) => p.amount > 0);
  if (used.length === 0) throw new Error("mixParts needs at least one paint");
  if (used.length === 1) return spectralColour(used[0].paint.hex);
  return mix(
    ...used.map((p): [Color, number] => {
      const c = spectralColour(p.paint.hex);
      return [c, Math.sqrt(p.amount * c.luminance ** -STRENGTH_GAMMA)];
    }),
  );
}

/** A paint prepared for many mixes: its K/S curve and mixing weight. */
export type Pigment = { ks: Float64Array; weight: number; /** ks × weight */ kw: Float64Array };

export function pigment(hex: string): Pigment {
  const c = spectralColour(hex);
  const weight = c.luminance ** (1 - STRENGTH_GAMMA);
  const ks = Float64Array.from(c.KS);
  return { ks, weight, kw: ks.map((v) => v * weight) };
}

// spectral.js turns reflectance into XYZ with a 3×38 matrix (CIE colour
// matching functions × D65). It isn't exported, but it's linear, so each
// column is the XYZ of a unit reflectance at one wavelength.
let cmf: Float64Array[] | null = null;
function colourMatching(size: number): Float64Array[] {
  if (!cmf) {
    const rows = [new Float64Array(size), new Float64Array(size), new Float64Array(size)];
    for (let k = 0; k < size; k++) {
      const basis = new Array<number>(size).fill(0);
      basis[k] = 1;
      const xyz = new Color(basis).XYZ;
      rows[0][k] = xyz[0];
      rows[1][k] = xyz[1];
      rows[2][k] = xyz[2];
    }
    cmf = rows;
  }
  return cmf;
}

/**
 * The same mix as mixColour, for the recipe search's inner loop: blends the
 * precomputed K/S curves (what spectral.mix does inside) and integrates the
 * reflectance straight to XYZ, with no allocations. Writes X, Y, Z to `out`.
 */
export function mixXyz(pigments: Pigment[], amounts: number[], count: number, out: Float64Array): void {
  const size = pigments[0].ks.length;
  const [cx, cy, cz] = colourMatching(size);
  let total = 0;
  for (let j = 0; j < count; j++) total += amounts[j] * pigments[j].weight;
  let x = 0, y = 0, z = 0;
  for (let k = 0; k < size; k++) {
    let ks = 0;
    for (let j = 0; j < count; j++) ks += pigments[j].kw[k] * amounts[j];
    ks /= total;
    const r = 1 + ks - Math.sqrt(ks * ks + 2 * ks);
    x += cx[k] * r;
    y += cy[k] * r;
    z += cz[k] * r;
  }
  out[0] = x;
  out[1] = y;
  out[2] = z;
}

/** XYZ (D65, Y = 1 for white) to OKLab, Björn Ottosson's matrices. */
export function xyzToOklab(x: number, y: number, z: number, out: Float64Array): void {
  const l = Math.cbrt(0.8189330101 * x + 0.3618667424 * y - 0.1288597137 * z);
  const m = Math.cbrt(0.0329845436 * x + 0.9293118715 * y + 0.0361456387 * z);
  const s = Math.cbrt(0.0482003018 * x + 0.2643662691 * y + 0.633851707 * z);
  out[0] = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  out[1] = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  out[2] = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
}

/** Mixes paints by volume and returns "#RRGGBB" (gamut-mapped). */
export function mixParts(parts: MixPart[]): string {
  return mixColour(parts).toString();
}
