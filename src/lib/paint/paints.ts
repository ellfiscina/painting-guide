// Paints and paint sets. Plain data, so sets cross the worker boundary.

export type Paint = {
  id: string;
  name: string;
  /** The paint's masstone as seen on paper, "#RRGGBB". */
  hex: string;
  /** Colour Index pigment code, e.g. "PB29". Informational only. */
  pigment?: string;
};

export type PaintSet = {
  id: string;
  name: string;
  paints: Paint[];
};

export const STARTER_SET: PaintSet = {
  id: "starter",
  name: "Starter set",
  paints: [
    { id: "white", name: "Titanium white", hex: "#F5F5F2", pigment: "PW6" },
    { id: "yellow", name: "Primary yellow", hex: "#FCD200", pigment: "PY74" },
    { id: "red", name: "Primary red", hex: "#D42A2C", pigment: "PR254" },
    { id: "blue", name: "Ultramarine blue", hex: "#1E2C8F", pigment: "PB29" },
    { id: "black", name: "Mars black", hex: "#1E1E1E", pigment: "PBk11" },
  ],
};

/** The starter set plus earth colours and a green: closer to a typical student box. */
export const EXTENDED_SET: PaintSet = {
  id: "extended",
  name: "Extended set",
  paints: [
    ...STARTER_SET.paints,
    { id: "lemon", name: "Lemon yellow", hex: "#F2E52E", pigment: "PY3" },
    { id: "ochre", name: "Yellow ochre", hex: "#C99A3B", pigment: "PY42" },
    { id: "crimson", name: "Alizarin crimson", hex: "#8E1C2C", pigment: "PR83" },
    { id: "sienna", name: "Burnt sienna", hex: "#8A4A2B", pigment: "PBr7" },
    { id: "umber", name: "Burnt umber", hex: "#4E3427", pigment: "PBr7" },
    { id: "phthalo-green", name: "Phthalo green", hex: "#0B5D4A", pigment: "PG7" },
    { id: "cerulean", name: "Cerulean blue", hex: "#2A7FBF", pigment: "PB36" },
  ],
};

export const BUILT_IN_SETS: PaintSet[] = [STARTER_SET, EXTENDED_SET];

/** Stands in for white in watercolour: tints come from adding water, so the paper shows through. */
export const WATER: Paint = { id: "water", name: "Water", hex: "#FFFFFF" };

/**
 * The set as used for watercolour: white paints (near-white, unsaturated)
 * are replaced by water, mixed as if it were the white of the paper.
 */
export function watercolourSet(set: PaintSet): PaintSet {
  const isWhite = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    return Math.min(r, g, b) >= 225 && Math.max(r, g, b) - Math.min(r, g, b) <= 20;
  };
  const paints = set.paints.filter((p) => !isWhite(p.hex) && p.id !== WATER.id);
  return { ...set, id: `${set.id}:watercolour`, paints: [WATER, ...paints] };
}

const HEX = /^#[0-9a-f]{6}$/i;

export function isValidHex(hex: string): boolean {
  return HEX.test(hex);
}

/** A new, editable set, starting as a copy of `from` (or empty). */
export function createCustomSet(from?: PaintSet, name = "My paints"): PaintSet {
  return { id: "custom", name, paints: from ? from.paints.map((p) => ({ ...p })) : [] };
}

/** Adds a paint with an id that is unique in the set. */
export function addPaint(set: PaintSet, name: string, hex: string): PaintSet {
  if (!isValidHex(hex)) throw new Error(`Invalid colour: ${hex}`);
  const base = slug(name) || "paint";
  const ids = new Set(set.paints.map((p) => p.id));
  let id = base;
  for (let n = 2; ids.has(id); n++) id = `${base}-${n}`;
  return { ...set, paints: [...set.paints, { id, name, hex: hex.toUpperCase() }] };
}

export function removePaint(set: PaintSet, id: string): PaintSet {
  return { ...set, paints: set.paints.filter((p) => p.id !== id) };
}

export function renamePaint(set: PaintSet, id: string, name: string): PaintSet {
  return { ...set, paints: set.paints.map((p) => (p.id === id ? { ...p, name } : p)) };
}

export function setPaintColour(set: PaintSet, id: string, hex: string): PaintSet {
  if (!isValidHex(hex)) throw new Error(`Invalid colour: ${hex}`);
  return {
    ...set,
    paints: set.paints.map((p) => (p.id === id ? { ...p, hex: hex.toUpperCase() } : p)),
  };
}

/** A key that changes whenever a mix result could change (colours and order). */
export function paintSetKey(set: PaintSet): string {
  return set.paints.map((p) => `${p.id}=${p.hex.toUpperCase()}`).join(",");
}

function slug(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * Checks data from outside the app (localStorage, a file) and returns a
 * clean PaintSet, or null when it isn't one. Paints with a bad colour or a
 * duplicate id are dropped.
 */
export function parsePaintSet(value: unknown): PaintSet | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (typeof v.id !== "string" || typeof v.name !== "string" || !Array.isArray(v.paints)) return null;
  const seen = new Set<string>();
  const paints: Paint[] = [];
  for (const p of v.paints as unknown[]) {
    if (!p || typeof p !== "object") continue;
    const q = p as Record<string, unknown>;
    if (typeof q.id !== "string" || typeof q.name !== "string" || typeof q.hex !== "string") continue;
    if (!isValidHex(q.hex) || seen.has(q.id)) continue;
    seen.add(q.id);
    paints.push({
      id: q.id,
      name: q.name,
      hex: q.hex.toUpperCase(),
      ...(typeof q.pigment === "string" ? { pigment: q.pigment } : {}),
    });
  }
  return { id: v.id, name: v.name, paints };
}
