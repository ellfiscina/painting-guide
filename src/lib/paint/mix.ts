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
export type Pigment = { ks: Float64Array; weight: number };

export function pigment(hex: string): Pigment {
  const c = spectralColour(hex);
  return { ks: Float64Array.from(c.KS), weight: c.luminance ** (1 - STRENGTH_GAMMA) };
}

/**
 * The same mix as mixColour, for the recipe search's inner loop: blends the
 * precomputed K/S curves directly (what spectral.mix does inside) and lets
 * spectral.js convert the reflectance. About twice as fast.
 */
export function mixPigments(pigments: Pigment[], amounts: number[]): Color {
  const n = pigments.length;
  let total = 0;
  for (let j = 0; j < n; j++) total += amounts[j] * pigments[j].weight;
  const size = pigments[0].ks.length;
  const R = new Array<number>(size);
  for (let k = 0; k < size; k++) {
    let ks = 0;
    for (let j = 0; j < n; j++) ks += pigments[j].ks[k] * amounts[j] * pigments[j].weight;
    ks /= total;
    R[k] = 1 + ks - Math.sqrt(ks * ks + 2 * ks);
  }
  return new Color(R);
}

/** Mixes paints by volume and returns "#RRGGBB" (gamut-mapped). */
export function mixParts(parts: MixPart[]): string {
  return mixColour(parts).toString();
}
