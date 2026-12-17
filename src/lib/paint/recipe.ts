import { converter, differenceCiede2000 } from "culori";
import { mixColour, mixPigments, pigment } from "./mix";
import { paintSetKey, type Paint, type PaintSet } from "./paints";

export type RecipePart = { paintId: string; amount: number };
export type RecipeQuality = "good" | "close" | "cannot-match";

export type Recipe = {
  /** Whole parts first (largest first), then the touch (0.25) if any. */
  parts: RecipePart[];
  /** Predicted colour of the mix. Empty when the paint set is empty. */
  resultHex: string;
  /** CIEDE2000 between target and result. */
  deltaE: number;
  quality: RecipeQuality;
};

export type RecipeOptions = {
  /** Whole parts per paint, 1..maxParts. */
  maxParts: number;
  /** Paints in a recipe, not counting the touch. */
  maxPaints: number;
  /** Size of a touch, in parts. */
  touch: number;
  /** A simpler recipe wins when it is within this many ΔE of the best. */
  simplerWithin: number;
  /** Quality thresholds (ΔE2000). */
  goodBelow: number;
  closeBelow: number;
  /** Sets bigger than this are cut down to `keepPaints` per target. */
  maxSearchPaints: number;
  keepPaints: number;
};

export const DEFAULT_RECIPE_OPTIONS: RecipeOptions = {
  maxParts: 6,
  maxPaints: 3,
  touch: 0.25,
  simplerWithin: 2,
  goodBelow: 5,
  closeBelow: 10,
  maxSearchPaints: 8,
  keepPaints: 6,
};

// Penalties (in ΔE) used only to choose among results within `simplerWithin`
// of the best: each extra paint, a touch, each extra part.
const PENALTY_PAINT = 0.6;
const PENALTY_TOUCH = 0.4;
const PENALTY_PART = 0.12;

/** One precomputed mix: paint indices with amounts; touch is the last entry when present. */
type Candidate = {
  idx: number[];
  amt: number[];
  touch: boolean;
  /** OKLab of the result, for the coarse search. */
  l: number;
  a: number;
  b: number;
  /** sRGB bytes, clipped. */
  rgb: [number, number, number];
  penalty: number;
};

const toOklab = converter("oklab");
const toLab = converter("lab");
const deltaE2000 = differenceCiede2000();

// How far (OKLab distance) past the nearest mix we still score with CIEDE2000.
// ΔE2000 of 2 is about 0.02 in OKLab; the margin leaves plenty of room.
const SHORTLIST_MARGIN = 0.05;
const SHORTLIST_MAX = 4000;

const tables = new Map<string, Candidate[]>();
const recipes = new Map<string, Recipe>();
const TABLE_CACHE_MAX = 48;
const RECIPE_CACHE_MAX = 2000;

/** Drops the caches (tests and memory pressure). */
export function clearRecipeCache(): void {
  tables.clear();
  recipes.clear();
}

/**
 * Finds the simplest mix of paints from `set` that matches `targetHex`.
 *
 * Tries every combination of 1-3 paints in whole parts 1-6, each with an
 * optional quarter-part touch of one more paint, mixed with spectral.js.
 * The closest mix by CIEDE2000 is the reference; among mixes within 2 ΔE of
 * it, the one with the lowest ΔE + simplicity penalty wins.
 *
 * Sets with more than 8 paints are cut to the 6 most useful for the target
 * (white, the darkest paint and the closest hues) so the search stays small.
 * Mixes are precomputed once per group of paints and cached, as are recipes.
 * Deterministic.
 */
export function findRecipe(
  targetHex: string,
  set: PaintSet,
  options: Partial<RecipeOptions> = {},
): Recipe {
  const o = { ...DEFAULT_RECIPE_OPTIONS, ...options };
  const target = targetHex.toUpperCase();
  const cacheKey = `${paintSetKey(set)}|${target}|${JSON.stringify(options)}`;
  const cached = recipes.get(cacheKey);
  if (cached) return cached;

  const recipe = search(target, set.paints, o);
  if (recipes.size >= RECIPE_CACHE_MAX) recipes.delete(recipes.keys().next().value!);
  recipes.set(cacheKey, recipe);
  return recipe;
}

function search(target: string, allPaints: Paint[], o: RecipeOptions): Recipe {
  if (allPaints.length === 0) {
    return { parts: [], resultHex: "", deltaE: Infinity, quality: "cannot-match" };
  }
  const t = toOklab(target)!;
  const paints =
    allPaints.length > o.maxSearchPaints ? usefulPaints(allPaints, t, o.keepPaints) : allPaints;
  const table = candidates(paints, o);

  // Coarse pass in OKLab, then CIEDE2000 on the shortlist.
  const dist = new Float64Array(table.length);
  let nearest = Infinity;
  for (let i = 0; i < table.length; i++) {
    const c = table[i];
    const d = Math.hypot(c.l - t.l, c.a - t.a, c.b - t.b);
    dist[i] = d;
    if (d < nearest) nearest = d;
  }
  let shortlist: number[] = [];
  for (let i = 0; i < table.length; i++) if (dist[i] <= nearest + SHORTLIST_MARGIN) shortlist.push(i);
  if (shortlist.length > SHORTLIST_MAX) {
    shortlist = shortlist.sort((x, y) => dist[x] - dist[y] || x - y).slice(0, SHORTLIST_MAX);
  }

  const targetLab = toLab(target)!;
  const dE = shortlist.map((i) => {
    const [r, g, b] = table[i].rgb;
    return deltaE2000(targetLab, toLab({ mode: "rgb", r: r / 255, g: g / 255, b: b / 255 })!);
  });
  const best = Math.min(...dE);

  let pick = -1;
  let pickScore = Infinity;
  shortlist.forEach((i, j) => {
    if (dE[j] > best + o.simplerWithin) return;
    const score = dE[j] + table[i].penalty;
    if (score < pickScore) {
      pickScore = score;
      pick = j;
    }
  });

  const c = table[shortlist[pick]];
  const order = c.idx.map((_, k) => k);
  const whole = c.touch ? order.slice(0, -1) : order;
  whole.sort((x, y) => c.amt[y] - c.amt[x] || x - y);
  if (c.touch) whole.push(order.length - 1);
  const parts = whole.map((k) => ({ paintId: paints[c.idx[k]].id, amount: c.amt[k] }));
  const resultHex = mixColour(parts.map((p) => ({ paint: paints.find((q) => q.id === p.paintId)!, amount: p.amount }))).toString();
  const deltaE = dE[pick];
  const quality: RecipeQuality =
    deltaE < o.goodBelow ? "good" : deltaE < o.closeBelow ? "close" : "cannot-match";
  return { parts, resultHex, deltaE, quality };
}

/**
 * The paints most useful for a target: the lightest (white), the darkest, and
 * the closest in hue (or in OKLab when the target is nearly grey).
 */
export function usefulPaints(
  paints: Paint[],
  target: { l: number; a: number; b: number },
  keep: number,
): Paint[] {
  const labs = paints.map((p) => toOklab(p.hex)!);
  const chosen = new Set<number>();
  let lightest = 0;
  let darkest = 0;
  labs.forEach((c, i) => {
    if (c.l > labs[lightest].l) lightest = i;
    if (c.l < labs[darkest].l) darkest = i;
  });
  chosen.add(lightest);
  chosen.add(darkest);

  const tc = Math.hypot(target.a, target.b);
  const th = Math.atan2(target.b, target.a);
  const GREY = 0.03;
  const score = (i: number) => {
    const c = labs[i];
    if (tc < GREY) return Math.hypot(c.l - target.l, c.a - target.a, c.b - target.b);
    if (Math.hypot(c.a, c.b) < GREY) return Math.PI / 2;
    const d = Math.abs(Math.atan2(c.b, c.a) - th);
    return Math.min(d, 2 * Math.PI - d);
  };
  const rest = paints
    .map((_, i) => i)
    .filter((i) => !chosen.has(i))
    .sort((x, y) => score(x) - score(y) || x - y);
  for (const i of rest) {
    if (chosen.size >= keep) break;
    chosen.add(i);
  }
  // Keep the set's order so tables are shared between targets.
  return paints.filter((_, i) => chosen.has(i));
}

function candidates(paints: Paint[], o: RecipeOptions): Candidate[] {
  const key = `${paints.map((p) => p.hex.toUpperCase()).join(",")}|${o.maxParts}|${o.maxPaints}|${o.touch}`;
  const hit = tables.get(key);
  if (hit) return hit;

  const out: Candidate[] = [];
  const n = paints.length;
  const pigments = paints.map((p) => pigment(p.hex));
  const add = (idx: number[], amt: number[], touch: boolean) => {
    const colour =
      idx.length === 1 ? mixColour([{ paint: paints[idx[0]], amount: 1 }]) : mixPigments(idx.map((i) => pigments[i]), amt);
    const [l, a, b] = colour.OKLab;
    const rgb = colour.sRGB.map((v) => Math.max(0, Math.min(255, Math.round(v)))) as [number, number, number];
    const wholeCount = touch ? idx.length - 1 : idx.length;
    const totalParts = amt.slice(0, wholeCount).reduce((s, v) => s + v, 0);
    const penalty =
      PENALTY_PAINT * (wholeCount - 1) +
      (touch ? PENALTY_TOUCH : 0) +
      PENALTY_PART * (totalParts - wholeCount);
    out.push({ idx, amt, touch, l, a, b, rgb, penalty });
  };

  for (const subset of subsets(n, o.maxPaints)) {
    const others = range(n).filter((i) => !subset.includes(i));
    for (const amounts of partVectors(subset.length, o.maxParts)) {
      const reduced = subset.length === 1 ? amounts[0] === 1 : gcdAll(amounts) === 1;
      // Without a touch, 2:2 is the same mix as 1:1.
      if (reduced) add(subset, amounts, false);
      for (const t of others) add([...subset, t], [...amounts, o.touch], true);
    }
  }

  if (tables.size >= TABLE_CACHE_MAX) tables.delete(tables.keys().next().value!);
  tables.set(key, out);
  return out;
}

function* subsets(n: number, maxSize: number): Generator<number[]> {
  const rec = function* (start: number, cur: number[]): Generator<number[]> {
    if (cur.length > 0) yield cur;
    if (cur.length === maxSize) return;
    for (let i = start; i < n; i++) yield* rec(i + 1, [...cur, i]);
  };
  yield* rec(0, []);
}

function* partVectors(size: number, max: number): Generator<number[]> {
  const v = new Array(size).fill(1);
  while (true) {
    yield [...v];
    let i = size - 1;
    while (i >= 0 && v[i] === max) v[i--] = 1;
    if (i < 0) return;
    v[i]++;
  }
}

function range(n: number): number[] {
  return Array.from({ length: n }, (_, i) => i);
}

function gcd(a: number, b: number): number {
  while (b) [a, b] = [b, a % b];
  return a;
}

function gcdAll(v: number[]): number {
  return v.reduce(gcd);
}
