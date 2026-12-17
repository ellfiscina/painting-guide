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
  /** Opaque: a third big mass is painted early only if it covers at least this share. */
  thirdMassShare: number;
  /** Regions touching the top edge (usually sky) count this much bigger when picking masses. */
  topEdgeBonus: number;
  /** OKLab L at or above this is light; below darkBelow is dark. */
  lightFrom: number;
  darkBelow: number;
  /** Highlights: the lightest light colours, together under this share of the image. */
  highlightMaxShare: number;
};

export const DEFAULT_STEP_OPTIONS: StepOptions = {
  minSteps: 5,
  maxSteps: 9,
  tinyShare: 0.015,
  thirdMassShare: 0.15,
  topEdgeBonus: 1.1,
  lightFrom: 0.72,
  darkBelow: 0.4,
  highlightMaxShare: 0.05,
};

type Group = {
  colours: Swatch[];
  area: number;
  /** Area-weighted OKLab lightness. */
  l: number;
  touchesTop: boolean;
  highlight: boolean;
};

/**
 * Orders the palette into painting steps. Step 0 is always the sketch (the
 * pipeline's big sketch shapes; it has no colours or regions). Then:
 *
 * - Opaque media (acrylic, oil, gouache): 5-9 paint steps. The 2-3 colours
 *   with the largest area come first (big masses; regions touching the top
 *   edge win near-ties), then the remaining darks, mids and lights, and the
 *   highlights last.
 * - Watercolour: highlights become a "reserve" step right after the sketch
 *   (leave the paper white), then colours from light to dark.
 *
 * Colours covering a tiny share of the image share a step with the colour
 * nearest in lightness. Steps are named by colour, never by content.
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

  let groups: Group[] = palette
    .filter((s) => (area.get(s.id) ?? 0) > 0)
    .map((s) => ({
      colours: [s],
      area: area.get(s.id)!,
      l: s.oklab.l,
      touchesTop: top.has(s.id),
      highlight: false,
    }));

  // Highlights: from the lightest colour down, light colours whose combined
  // share stays under highlightMaxShare. One big white sky is not a highlight.
  let covered = 0;
  for (const g of [...groups].sort((p, q) => q.l - p.l || p.colours[0].id.localeCompare(q.colours[0].id))) {
    const share = g.area / total;
    if (g.l < o.lightFrom || covered + share >= o.highlightMaxShare) break;
    g.highlight = true;
    covered += share;
  }
  const highlights = groups.filter((g) => g.highlight);
  groups = groups.filter((g) => !g.highlight);
  const highlight = highlights.length > 0 ? highlights.reduce(mergeGroups) : null;

  // Merge tiny steps, then too many steps, into the step nearest in lightness.
  const slots = () => groups.length + (highlight ? 1 : 0);
  for (;;) {
    if (groups.length < 2) break;
    const bySize = [...groups].sort((p, q) => p.area - q.area || p.l - q.l);
    const smallest = bySize[0];
    const tiny = smallest.area / total < o.tinyShare && slots() > o.minSteps;
    if (!tiny && slots() <= o.maxSteps) break;
    let into: Group | null = null;
    for (const g of groups) {
      if (g === smallest) continue;
      const d = Math.abs(g.l - smallest.l);
      const bd = into ? Math.abs(into.l - smallest.l) : Infinity;
      if (d < bd - 1e-9 || (Math.abs(d - bd) <= 1e-9 && into && g.area > into.area)) into = g;
    }
    groups = groups.filter((g) => g !== smallest && g !== into);
    groups.push(mergeGroups(into!, smallest));
  }

  const byLight = (p: Group, q: Group) => p.l - q.l || p.colours[0].id.localeCompare(q.colours[0].id);
  let ordered: Group[];
  let reserveFirst = false;
  if (isOpaque(medium)) {
    const weight = (g: Group) => g.area * (g.touchesTop ? o.topEdgeBonus : 1);
    const bySize = [...groups].sort((p, q) => weight(q) - weight(p) || byLight(p, q));
    const masses = bySize.slice(0, 2);
    if (bySize[2] && bySize[2].area / total >= o.thirdMassShare) masses.push(bySize[2]);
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
  const used = new Map<string, number>();
  ordered.forEach((g, i) => {
    const reserve = reserveFirst && i === 0;
    const colourIds = g.colours.map((s) => s.id);
    const regionIds = colourIds.flatMap((id) => regionsOf.get(id) ?? []).sort((a, b) => a - b);
    let name: string;
    if (reserve) name = "Leave white";
    else {
      // Named after the step's biggest colour.
      const main = [...g.colours].sort(
        (p, q) => (area.get(q.id) ?? 0) - (area.get(p.id) ?? 0) || p.id.localeCompare(q.id),
      )[0];
      const base = colourName(main.hex);
      const n = (used.get(base) ?? 0) + 1;
      used.set(base, n);
      name = n === 1 ? base : `${base} ${n}`;
    }
    steps.push({
      id: `${reserve ? "reserve" : "paint"}:${colourIds.join(",")}`,
      index: steps.length,
      name,
      kind: reserve ? "reserve" : "paint",
      colourIds,
      regionIds,
    });
  });
  return steps;
}

function mergeGroups(p: Group, q: Group): Group {
  const area = p.area + q.area;
  return {
    colours: [...p.colours, ...q.colours],
    area,
    l: (p.l * p.area + q.l * q.area) / area,
    touchesTop: p.touchesTop || q.touchesTop,
    highlight: p.highlight && q.highlight,
  };
}
