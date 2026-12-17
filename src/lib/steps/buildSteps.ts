import type { Region } from "@/lib/pipeline/types";
import type { Swatch } from "@/lib/paint/palette";
import { colourName } from "./colourName";

export type Medium = "acrylic" | "oil" | "gouache" | "watercolour";

export const MEDIA: Medium[] = ["acrylic", "oil", "gouache", "watercolour"];

/** Opaque media cover what is underneath; watercolour does not. */
export function isOpaque(medium: Medium): boolean {
  return medium !== "watercolour";
}

export type StepKind = "sketch" | "paint" | "reserve";

export type Step = {
  id: string;
  /** Position in the list, from 0. */
  index: number;
  /** A colour name such as "Deep green"; the user may rename it. */
  name: string;
  kind: StepKind;
  /** Swatch ids (palette colours) painted in this step. */
  colourIds: string[];
  /** Colour-block regions painted (or reserved) in this step. */
  regionIds: number[];
};

export type StepOptions = {
  /** Paint steps for opaque media aim for this range. */
  minSteps: number;
  maxSteps: number;
  /** A step covering less than this share of the image is merged into the step nearest in lightness. */
  tinyShare: number;
  /**
   * A tiny colour this far (OKLab distance) from every other step keeps its
   * own step, like a red berry in green grass, unless there are too many steps.
   */
  keepDistinct: number;
  /** Opaque: a colour is a big mass, painted early, only if it covers at least this share. */
  massShare: number;
  /** Opaque: at most this many big masses. */
  maxMasses: number;
  /**
   * Opaque: lighter-than-average colours touching the top edge are treated
   * together as the sky; they go first if together they cover this share.
   */
  skyShare: number;
  /** OKLab L at or above this is light; below darkBelow is dark. */
  lightFrom: number;
  darkBelow: number;
  /** Highlights: near-white colours (L and chroma limits), together under highlightMaxShare. */
  highlightMinL: number;
  highlightMaxChroma: number;
  highlightMaxShare: number;
};

export const DEFAULT_STEP_OPTIONS: StepOptions = {
  minSteps: 5,
  maxSteps: 9,
  tinyShare: 0.015,
  keepDistinct: 0.15,
  massShare: 0.15,
  maxMasses: 3,
  skyShare: 0.1,
  lightFrom: 0.72,
  darkBelow: 0.4,
  highlightMinL: 0.86,
  highlightMaxChroma: 0.05,
  highlightMaxShare: 0.05,
};

type Group = {
  colours: Swatch[];
  area: number;
  /** Area-weighted OKLab colour. */
  l: number;
  a: number;
  b: number;
  touchesTop: boolean;
  highlight: boolean;
};

/**
 * Orders the palette into painting steps. Step 0 is always the sketch (the
 * pipeline's big sketch shapes; it has no colours or regions). Then:
 *
 * - Opaque media (acrylic, oil, gouache): 5-9 paint steps. Big masses come
 *   first: the sky (lighter-than-average colours touching the top edge,
 *   judged together) and then the largest colours, each covering at least
 *   15%, at most 3 masses in all. Then the remaining darks, mids and lights,
 *   and the highlights last.
 * - Watercolour: highlights become a "reserve" step right after the sketch
 *   (leave the paper white), then colours from light to dark.
 *
 * Highlights are near-white colours (light and unsaturated) covering under
 * 5% together; a pale peach or beige is painted, not reserved.
 *
 * Colours covering a tiny share of the image share a step with the colour
 * nearest in lightness, unless they stand out from every other step. Steps
 * are named by colour, never by content.
 */
export function buildSteps(
  regions: Region[],
  palette: Swatch[],
  medium: Medium,
  options: Partial<StepOptions> = {},
): Step[] {
  const o = { ...DEFAULT_STEP_OPTIONS, ...options };
  const swatchOf = new Map<number, Swatch>();
  for (const s of palette) for (const c of s.clusters) swatchOf.set(c, s);

  const area = new Map<string, number>();
  const top = new Set<string>();
  const regionsOf = new Map<string, number[]>();
  let total = 0;
  for (const r of regions) {
    const s = swatchOf.get(r.cluster);
    if (!s) continue;
    area.set(s.id, (area.get(s.id) ?? 0) + r.area);
    if (r.bbox.y === 0) top.add(s.id);
    regionsOf.set(s.id, [...(regionsOf.get(s.id) ?? []), r.id]);
    total += r.area;
  }
  total ||= 1;
  const share = (g: Group) => g.area / total;
  const byId = (p: Group, q: Group) => p.colours[0].id.localeCompare(q.colours[0].id);

  let groups: Group[] = palette
    .filter((s) => (area.get(s.id) ?? 0) > 0)
    .map((s) => ({
      colours: [s],
      area: area.get(s.id)!,
      ...s.oklab,
      touchesTop: top.has(s.id),
      highlight: false,
    }));

  // Highlights: from the lightest colour down, near-white colours whose
  // combined share stays under highlightMaxShare. A big white sky is not one.
  let covered = 0;
  for (const g of [...groups].sort((p, q) => q.l - p.l || byId(p, q))) {
    const nearWhite = g.l >= o.highlightMinL && Math.hypot(g.a, g.b) < o.highlightMaxChroma;
    if (!nearWhite || covered + share(g) >= o.highlightMaxShare) break;
    g.highlight = true;
    covered += share(g);
  }
  const highlights = groups.filter((g) => g.highlight);
  groups = groups.filter((g) => !g.highlight);
  const highlight = highlights.length > 0 ? highlights.reduce(mergeGroups) : null;

  // Merge tiny steps, then too many steps, into the step nearest in lightness.
  const slots = () => groups.length + (highlight ? 1 : 0);
  const distance = (p: Group, q: Group) => Math.hypot(p.l - q.l, p.a - q.a, p.b - q.b);
  const distinct = (g: Group) => groups.every((h) => h === g || distance(g, h) > o.keepDistinct);
  while (groups.length >= 2) {
    const bySize = [...groups].sort((p, q) => p.area - q.area || p.l - q.l || byId(p, q));
    let pick: Group | undefined;
    if (slots() > o.minSteps) pick = bySize.find((g) => share(g) < o.tinyShare && !distinct(g));
    if (!pick && slots() > o.maxSteps) pick = bySize[0];
    if (!pick) break;
    let into: Group | null = null;
    for (const g of groups) {
      if (g === pick) continue;
      const d = Math.abs(g.l - pick.l);
      const bd = into ? Math.abs(into.l - pick.l) : Infinity;
      if (d < bd - 1e-9 || (Math.abs(d - bd) <= 1e-9 && into && g.area > into.area)) into = g;
    }
    groups = groups.filter((g) => g !== pick && g !== into);
    groups.push(mergeGroups(into!, pick));
  }

  const byLight = (p: Group, q: Group) => p.l - q.l || byId(p, q);
  const bigFirst = (p: Group, q: Group) => q.area - p.area || byLight(p, q);
  let ordered: Group[];
  let reserveFirst = false;
  if (isOpaque(medium)) {
    // The sky: lighter-than-average colours touching the top edge, together.
    const meanL = groups.reduce((sum, g) => sum + g.l * g.area, 0) / (groups.reduce((sum, g) => sum + g.area, 0) || 1);
    const sky = groups.filter((g) => g.touchesTop && g.l >= meanL).sort(bigFirst);
    const masses = sky.reduce((sum, g) => sum + share(g), 0) >= o.skyShare ? sky.slice(0, o.maxMasses) : [];
    for (const g of [...groups].sort(bigFirst)) {
      if (masses.length >= o.maxMasses) break;
      if (masses.includes(g)) continue;
      // The very first step is always the biggest colour, whatever its size.
      if (masses.length > 0 && share(g) < o.massShare) break;
      masses.push(g);
    }
    const band = (g: Group) => (g.l < o.darkBelow ? 0 : g.l >= o.lightFrom ? 2 : 1);
    const rest = groups
      .filter((g) => !masses.includes(g))
      .sort((p, q) => band(p) - band(q) || byLight(p, q));
    ordered = [...masses, ...rest, ...(highlight ? [highlight] : [])];
  } else {
    reserveFirst = highlight !== null;
    ordered = [...(highlight ? [highlight] : []), ...[...groups].sort((p, q) => byLight(q, p))];
  }

  const steps: Step[] = [
    { id: "sketch", index: 0, name: "Sketch", kind: "sketch", colourIds: [], regionIds: [] },
  ];
  const baseNames: string[] = [];
  ordered.forEach((g, i) => {
    const reserve = reserveFirst && i === 0;
    const colourIds = g.colours.map((s) => s.id);
    const regionIds = colourIds.flatMap((id) => regionsOf.get(id) ?? []).sort((a, b) => a - b);
    // Named after the step's biggest colour.
    const main = [...g.colours].sort(
      (p, q) => (area.get(q.id) ?? 0) - (area.get(p.id) ?? 0) || p.id.localeCompare(q.id),
    )[0];
    baseNames.push(reserve ? "Leave white" : colourName(main.hex));
    steps.push({
      id: `${reserve ? "reserve" : "paint"}:${colourIds.join(",")}`,
      index: steps.length,
      name: "",
      kind: reserve ? "reserve" : "paint",
      colourIds,
      regionIds,
    });
  });
  const names = distinctNames(baseNames, ordered.map((g) => g.l));
  names.forEach((n, i) => (steps[i + 1].name = n));
  return steps;
}

/**
 * Tells apart steps that would share a name by lightness: of two, the
 * darker gets "darker" and the lighter "lighter"; of three, the middle one
 * keeps the plain name. More than three fall back to numbers.
 */
function distinctNames(names: string[], lightness: number[]): string[] {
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

function mergeGroups(p: Group, q: Group): Group {
  const area = p.area + q.area;
  const mix = (x: number, y: number) => (x * p.area + y * q.area) / area;
  return {
    colours: [...p.colours, ...q.colours],
    area,
    l: mix(p.l, q.l),
    a: mix(p.a, q.a),
    b: mix(p.b, q.b),
    touchesTop: p.touchesTop || q.touchesTop,
    highlight: p.highlight && q.highlight,
  };
}
