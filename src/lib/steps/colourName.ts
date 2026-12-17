import { converter } from "culori";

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
