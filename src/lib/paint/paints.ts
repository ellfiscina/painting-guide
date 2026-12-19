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

/**
 * A fuller acrylic palette: two blues, two reds, two yellows, a green and the
 * earths. Pigment codes are the usual ones for these names; brands differ,
 * so the tube's label wins (sap green is often a mix of pigments).
 */
export const EXTENDED_SET: PaintSet = {
  id: "extended",
  name: "Extended",
  paints: [
    { id: "white", name: "Titanium white", hex: "#F5F5F2", pigment: "PW6" },
    { id: "lemon", name: "Lemon yellow", hex: "#F2E52E", pigment: "PY3" },
    { id: "ochre", name: "Yellow ochre", hex: "#C99A3B", pigment: "PY42" },
    { id: "naphthol-red", name: "Naphthol red light", hex: "#E0402F", pigment: "PR112" },
    { id: "quinacridone-rose", name: "Quinacridone rose", hex: "#B8235A", pigment: "PV19" },
    { id: "ultramarine", name: "Ultramarine blue", hex: "#1E2C8F", pigment: "PB29" },
    { id: "prussian", name: "Prussian blue", hex: "#14304C", pigment: "PB27" },
    { id: "sap-green", name: "Sap green", hex: "#3F5B22" },
    { id: "sienna", name: "Burnt sienna", hex: "#8A4A2B", pigment: "PBr7" },
    { id: "raw-umber", name: "Raw umber", hex: "#4F4134", pigment: "PBr7" },
    { id: "black", name: "Lamp black", hex: "#1C1C1C", pigment: "PBk6" },
  ],
};

/** A HIMI gouache set. Pigment codes are not filled in yet. */
export const HIMI_GOUACHE_SET: PaintSet = {
  id: "himi-gouache",
  name: "HIMI gouache",
  paints: [
    { id: "white", name: "Titanium white", hex: "#F5F5F2" },
    { id: "lemon", name: "Lemon yellow", hex: "#F4E63A" },
    { id: "medium-yellow", name: "Medium yellow", hex: "#F6C21C" },
    { id: "earth-yellow", name: "Earth yellow", hex: "#C9A04B" },
    { id: "ochre", name: "Ochre", hex: "#C48A2C" },
    { id: "ponceau", name: "Ponceau", hex: "#E3342F" },
    { id: "deep-red", name: "Deep red", hex: "#A4161A" },
    { id: "rose", name: "Rose", hex: "#E06A8E" },
    { id: "violet", name: "Violet", hex: "#5A2E8A" },
    { id: "ultramarine", name: "Ultramarine", hex: "#26349C" },
    { id: "prussian", name: "Prussian blue", hex: "#16365A" },
    { id: "acid-blue", name: "Acid blue", hex: "#1F9FD8" },
    { id: "jade-green", name: "Jade green", hex: "#1F9A7A" },
    { id: "grass-green", name: "Grass green", hex: "#3E9B3A" },
    { id: "pale-green", name: "Pale green", hex: "#A6D8A0" },
    { id: "burnt-umber", name: "Burnt umber", hex: "#4E3427" },
    { id: "black", name: "Black", hex: "#1C1C1C" },
  ],
};

export const BUILT_IN_SETS: PaintSet[] = [STARTER_SET, EXTENDED_SET, HIMI_GOUACHE_SET];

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
