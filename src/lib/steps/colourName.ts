import { converter } from "culori";
import type { Swatch } from "@/lib/paint/palette";

const toOklch = converter("oklch");

/**
 * Lightness words, darkest first, with the OKLCh L each one starts at.
 * Saturated colours have a high OKLab L (pure orange is about 0.69), so
 * "mid" reaches up to 0.72.
 */
const LIGHTNESS: [number, string][] = [
  [0, "dark"],
  [0.35, "deep"],
  [0.55, "mid"],
  [0.72, "light"],
  [0.82, "pale"],
];

/** Hue words by OKLCh hue angle: [from, to) in degrees, wrapping at 360. */
const HUES: [number, number, string][] = [
  [350, 25, "pink"], // reddish pinks; darker ones become red below
  [25, 50, "red"],
  [50, 75, "orange"],
  [75, 110, "ochre"],
  [110, 135, "yellow-green"],
  [135, 200, "green"],
  [200, 275, "blue"],
  [275, 350, "violet"],
];

/** Below this OKLCh chroma a colour is a grey. */
const GREY_CHROMA = 0.025;
/** Below this, a cool colour is a tinted grey ("blue-grey"); warm ones read as brown. */
const TINTED_CHROMA = 0.04;
const COOL: Record<string, string> = {
  blue: "blue-grey",
  green: "green-grey",
  "yellow-green": "green-grey",
  violet: "violet-grey",
};

function hueWord(h: number, l: number, c: number): string {
  const hue = ((h % 360) + 360) % 360;
  let word = "red";
  for (const [from, to, w] of HUES) {
    const inside = from < to ? hue >= from && hue < to : hue >= from || hue < to;
    if (inside) {
      word = w;
      break;
    }
  }
  // Dark pinks read as red; dull, darker warm colours read as brown.
  if (word === "pink" && l < 0.6) word = "red";
  if ((word === "orange" || word === "ochre" || word === "red") && l < 0.62 && c < 0.13) word = "brown";
  return word;
}

/**
 * A plain colour name such as "Pale blue" or "Deep green", from a lookup
 * table on OKLCh lightness, chroma and hue. Used to name painting steps,
 * because the pipeline has no idea what is in the picture.
 */
export function colourName(hex: string): string {
  const c = toOklch(hex);
  if (!c) return "Colour";
  const l = c.l;
  const chroma = c.c ?? 0;
  if (chroma < GREY_CHROMA || c.h === undefined) {
    if (l >= 0.94) return "White";
    if (l < 0.22) return "Black";
  }
  let light = LIGHTNESS[0][1];
  for (const [from, w] of LIGHTNESS) if (l >= from) light = w;
  let hue = chroma < GREY_CHROMA || c.h === undefined ? "grey" : hueWord(c.h, l, chroma);
  if (chroma < TINTED_CHROMA && COOL[hue]) hue = COOL[hue];
  const name = `${light} ${hue}`;
  return name[0].toUpperCase() + name.slice(1);
}

/** A distinct colour name for each swatch, by id ("Deep green, darker" when two share one). */
export function swatchNames(palette: Pick<Swatch, "id" | "hex" | "oklab">[]): Map<string, string> {
  const names = distinctNames(palette.map((s) => colourName(s.hex)), palette.map((s) => s.oklab.l));
  return new Map(palette.map((s, i) => [s.id, names[i]]));
}

/**
 * Tells apart steps that would share a name by lightness: of two, the
 * darker gets "darker" and the lighter "lighter"; of three, the middle one
 * keeps the plain name. More than three fall back to numbers.
 */
export function distinctNames(names: string[], lightness: number[]): string[] {
  const out = [...names];
  const seen = new Map<string, number[]>();
  names.forEach((n, i) => seen.set(n, [...(seen.get(n) ?? []), i]));
  for (const [name, idx] of seen) {
    if (idx.length < 2) continue;
    const dark = [...idx].sort((p, q) => lightness[p] - lightness[q] || p - q);
    if (idx.length <= 3) {
      out[dark[0]] = `${name}, darker`;
      out[dark[dark.length - 1]] = `${name}, lighter`;
    } else {
      dark.forEach((i, k) => (out[i] = `${name} ${k + 1}`));
    }
  }
  return out;
}
