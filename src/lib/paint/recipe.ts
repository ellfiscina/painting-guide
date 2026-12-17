import { converter, differenceCiede2000 } from "culori";
import { mixColour, mixXyz, pigment, xyzToOklab, type Pigment } from "./mix";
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
  maxSearchPaints: 12,
  keepPaints: 10,
};

// Penalties (in ΔE) used only to choose among results within `simplerWithin`
// of the best: each extra paint, a touch, each extra part.
const PENALTY_PAINT = 0.6;
const PENALTY_TOUCH = 0.4;
const PENALTY_PART = 0.12;

const NONE = 255;

/**
 * Every mix for one group of paints, in flat typed arrays (about 23 bytes a
 * mix; 12 paints is ~490k mixes, ~11 MB). Mix i uses paints idx[4i..4i+2]
 * (NONE when unused) in whole parts amt[3i..3i+2], plus a touch of
 * idx[4i+3] when that is not NONE.
 */
type Table = {
  size: number;
  idx: Uint8Array;
  amt: Uint8Array;
  /** OKLab of each mix, for the coarse search. */
  lab: Float32Array;
  penalty: Float32Array;
  pigments: Pigment[];
};

const toOklab = converter("oklab");
const toLab = converter("lab");
const deltaE2000 = differenceCiede2000();

// How far (OKLab distance) past the nearest mix we still score with CIEDE2000.
// ΔE2000 of 2 is about 0.02 in OKLab; the margin leaves plenty of room.
const SHORTLIST_MARGIN = 0.05;
const SHORTLIST_MAX = 4000;

const tables = new Map<string, Table>();
const recipes = new Map<string, Recipe>();
// A table for 12 paints is ~11 MB; keep memory bounded on an iPad.
const TABLE_CACHE_MAX = 3;
const RECIPE_CACHE_MAX = 2000;

/** Drops the caches (tests and memory pressure). */
export function clearRecipeCache(): void {
  tables.clear();
  recipes.clear();
}

/** Cache sizes, for tests. */
export function recipeCacheSize(): { tables: number; recipes: number } {
  return { tables: tables.size, recipes: recipes.size };
}

/**
 * Finds the simplest mix of paints from `set` that matches `targetHex`.
 *
 * Tries every combination of 1-3 paints in whole parts 1-6, each with an
 * optional quarter-part touch of one more paint, mixed with spectral.js.
 * The closest mix by CIEDE2000 is the reference; among mixes within 2 ΔE of
 * it, the one with the lowest ΔE + simplicity penalty wins.
 *
 * Sets of up to 12 paints are searched in full, from one table of mixes
 * shared by every target. Bigger sets are cut to the 10 most useful paints
 * per target (white, the darkest paint and the closest hues). Tables and
 * recipes are cached, with bounded size. Deterministic.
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
  const { size, lab } = table;

  // Coarse pass in OKLab, then CIEDE2000 on the shortlist.
  const dist = new Float32Array(size);
  let nearest = Infinity;
  for (let i = 0; i < size; i++) {
    const dl = lab[3 * i] - t.l, da = lab[3 * i + 1] - t.a, db = lab[3 * i + 2] - t.b;
    const d = Math.sqrt(dl * dl + da * da + db * db);
    dist[i] = d;
    if (d < nearest) nearest = d;
  }
  let shortlist: number[] = [];
  for (let i = 0; i < size; i++) if (dist[i] <= nearest + SHORTLIST_MARGIN) shortlist.push(i);
  if (shortlist.length > SHORTLIST_MAX) {
    shortlist = shortlist.sort((x, y) => dist[x] - dist[y] || x - y).slice(0, SHORTLIST_MAX);
  }

  const targetLab = toLab(target)!;
  const xyz = new Float64Array(3);
  const ps: Pigment[] = [];
  const amounts: number[] = [];
  const dE = shortlist.map((i) => {
    const n = unpack(table, i, ps, amounts, o.touch);
    mixXyz(ps, amounts, n, xyz);
    return deltaE2000(targetLab, toLab({ mode: "xyz65", x: xyz[0], y: xyz[1], z: xyz[2] })!);
  });
  let best = Infinity;
  for (const d of dE) if (d < best) best = d;

  let pick = -1;
  let pickScore = Infinity;
  shortlist.forEach((i, j) => {
    if (dE[j] > best + o.simplerWithin) return;
    const score = dE[j] + table.penalty[i];
    if (score < pickScore) {
      pickScore = score;
      pick = j;
    }
  });

  const i = shortlist[pick];
  const whole: RecipePart[] = [];
  for (let k = 0; k < 3; k++) {
    const p = table.idx[4 * i + k];
    if (p !== NONE) whole.push({ paintId: paints[p].id, amount: table.amt[3 * i + k] });
  }
  whole.sort((x, y) => y.amount - x.amount);
  const touch = table.idx[4 * i + 3];
  const parts = touch === NONE ? whole : [...whole, { paintId: paints[touch].id, amount: o.touch }];
  const byId = new Map(paints.map((p) => [p.id, p]));
  const resultHex = mixColour(parts.map((p) => ({ paint: byId.get(p.paintId)!, amount: p.amount }))).toString();
  const deltaE = dE[pick];
  const quality: RecipeQuality =
    deltaE < o.goodBelow ? "good" : deltaE < o.closeBelow ? "close" : "cannot-match";
  return { parts, resultHex, deltaE, quality };
}

/** Fills `ps`/`amounts` with mix i's pigments and amounts; returns how many. */
function unpack(table: Table, i: number, ps: Pigment[], amounts: number[], touchAmount: number): number {
  let n = 0;
  for (let k = 0; k < 3; k++) {
    const p = table.idx[4 * i + k];
    if (p === NONE) continue;
    ps[n] = table.pigments[p];
    amounts[n++] = table.amt[3 * i + k];
  }
  const t = table.idx[4 * i + 3];
  if (t !== NONE) {
    ps[n] = table.pigments[t];
    amounts[n++] = touchAmount;
  }
  return n;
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

function candidates(paints: Paint[], o: RecipeOptions): Table {
  const key = `${paints.map((p) => p.hex.toUpperCase()).join(",")}|${o.maxParts}|${o.maxPaints}|${o.touch}`;
  const hit = tables.get(key);
  if (hit) {
    // Most recently used last, so eviction drops the oldest.
    tables.delete(key);
    tables.set(key, hit);
    return hit;
  }

  const n = paints.length;
  const pigments = paints.map((p) => pigment(p.hex));

  // Count first, so the table is allocated once.
  let size = 0;
  for (const subset of subsets(n, o.maxPaints))
    for (const amounts of partVectors(subset.length, o.maxParts)) {
      if (isReduced(amounts)) size++;
      size += n - subset.length;
    }

  const table: Table = {
    size,
    idx: new Uint8Array(4 * size).fill(NONE),
    amt: new Uint8Array(3 * size),
    lab: new Float32Array(3 * size),
    penalty: new Float32Array(size),
    pigments,
  };
  const ps: Pigment[] = [];
  const amt: number[] = [];
  const xyz = new Float64Array(3);
  const ok = new Float64Array(3);
  let i = 0;
  const add = (subset: number[], amounts: number[], touch: number) => {
    let total = 0;
    for (let k = 0; k < subset.length; k++) {
      table.idx[4 * i + k] = subset[k];
      table.amt[3 * i + k] = amounts[k];
      ps[k] = pigments[subset[k]];
      amt[k] = amounts[k];
      total += amounts[k];
    }
    let count = subset.length;
    table.idx[4 * i + 3] = touch;
    if (touch !== NONE) {
      ps[count] = pigments[touch];
      amt[count++] = o.touch;
    }
    mixXyz(ps, amt, count, xyz);
    xyzToOklab(xyz[0], xyz[1], xyz[2], ok);
    table.lab[3 * i] = ok[0];
    table.lab[3 * i + 1] = ok[1];
    table.lab[3 * i + 2] = ok[2];
    table.penalty[i] =
      PENALTY_PAINT * (subset.length - 1) +
      (touch !== NONE ? PENALTY_TOUCH : 0) +
      PENALTY_PART * (total - subset.length);
    i++;
  };
  for (const subset of subsets(n, o.maxPaints))
    for (const amounts of partVectors(subset.length, o.maxParts)) {
      // Without a touch, 2:2 is the same mix as 1:1.
      if (isReduced(amounts)) add(subset, amounts, NONE);
      for (let t = 0; t < n; t++) if (!subset.includes(t)) add(subset, amounts, t);
    }

  if (tables.size >= TABLE_CACHE_MAX) tables.delete(tables.keys().next().value!);
  tables.set(key, table);
  return table;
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

function gcd(a: number, b: number): number {
  while (b) [a, b] = [b, a % b];
  return a;
}

/** 1 part of a single paint, or parts with no common factor. */
function isReduced(amounts: number[]): boolean {
  return amounts.length === 1 ? amounts[0] === 1 : gcdAll(amounts) === 1;
}

function gcdAll(v: number[]): number {
  return v.reduce(gcd);
}
