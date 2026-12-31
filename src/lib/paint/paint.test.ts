import { converter, differenceCiede2000 } from "culori";
import { beforeEach, describe, expect, it } from "vitest";
import {
  BUILT_IN_SETS,
  EXTENDED_SET,
  HIMI_GOUACHE_SET,
  STARTER_SET,
  addPaint,
  buildPalette,
  groupClusters,
  withSwatchColours,
  clearRecipeCache,
  createCustomSet,
  parsePaintSet,
  findRecipe,
  isValidHex,
  mixParts,
  mixColour,
  mixXyz,
  pigment,
  recipeCacheSize,
  xyzToOklab,
  removePaint,
  renamePaint,
  setPaintColour,
  usefulPaints,
  shortPaintNames,
  recipeText,
  type PaintSet,
} from ".";
import { rgbToOklab } from "@/lib/pipeline/colour";
import type { Cluster } from "@/lib/pipeline/types";

const lch = converter("oklch");
const de = differenceCiede2000();
const paint = (id: string) => STARTER_SET.paints.find((p) => p.id === id)!;

beforeEach(() => clearRecipeCache());


/** The starter set plus earths and a green: a 12-paint set that contains STARTER_SET. */
const STUDENT_SET: PaintSet = {
  id: "student",
  name: "Student set",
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

describe("mixParts", () => {
  it("white + blue is a lighter blue", () => {
    const blue = lch(paint("blue").hex)!;
    const mix = lch(mixParts([{ paint: paint("white"), amount: 1 }, { paint: paint("blue"), amount: 1 }]))!;
    expect(mix.l).toBeGreaterThan(blue.l);
    expect(mix.h!).toBeGreaterThan(230);
    expect(mix.h!).toBeLessThan(290);
  });

  it("yellow + blue is a green", () => {
    const mix = lch(mixParts([{ paint: paint("yellow"), amount: 1 }, { paint: paint("blue"), amount: 1 }]))!;
    expect(mix.h!).toBeGreaterThan(120);
    expect(mix.h!).toBeLessThan(170);
    expect(mix.c).toBeGreaterThan(0.05);
  });

  it("weighs parts linearly: more yellow gives a yellower green", () => {
    const y = paint("yellow");
    const b = paint("blue");
    const h1 = lch(mixParts([{ paint: y, amount: 1 }, { paint: b, amount: 1 }]))!.h!;
    const h3 = lch(mixParts([{ paint: y, amount: 3 }, { paint: b, amount: 1 }]))!.h!;
    expect(h3).toBeLessThan(h1);
  });

  it("treats black as a strong paint: 1 white + 1 black is a dark grey", () => {
    const grey = lch(mixParts([{ paint: paint("white"), amount: 1 }, { paint: paint("black"), amount: 1 }]))!;
    expect(grey.l).toBeLessThan(0.5);
  });

  it("the search's fast mix matches mixColour", () => {
    const ps = [paint("white"), paint("red"), paint("blue"), paint("yellow")];
    const amounts = [3, 2, 1, 0.25];
    const xyz = new Float64Array(3);
    const ok = new Float64Array(3);
    mixXyz(ps.map((p) => pigment(p.hex)), amounts, 4, xyz);
    xyzToOklab(xyz[0], xyz[1], xyz[2], ok);
    const ref = mixColour(ps.map((p, i) => ({ paint: p, amount: amounts[i] })));
    ref.XYZ.forEach((v, i) => expect(xyz[i]).toBeCloseTo(v, 10));
    ref.OKLab.forEach((v, i) => expect(ok[i]).toBeCloseTo(v, 3));
  });

  it("one paint returns its own colour", () => {
    expect(mixParts([{ paint: paint("red"), amount: 2 }])).toBe(paint("red").hex);
  });
});

describe("findRecipe", () => {
  it("a paint's own colour returns that single paint", () => {
    for (const p of STARTER_SET.paints) {
      const r = findRecipe(p.hex, STARTER_SET);
      expect(r.parts).toEqual([{ paintId: p.id, amount: 1 }]);
      expect(r.deltaE).toBeLessThan(0.5);
      expect(r.quality).toBe("good");
    }
  });

  it("finds a known mix", () => {
    const target = mixParts([{ paint: paint("yellow"), amount: 2 }, { paint: paint("blue"), amount: 1 }]);
    const r = findRecipe(target, STARTER_SET);
    expect(r.quality).toBe("good");
    expect(r.deltaE).toBeLessThan(2);
    expect(r.parts.map((p) => p.paintId)).toContain("blue");
  });

  it("uses at most 3 paints plus a touch, in whole parts 1-6", () => {
    for (const hex of ["#7A8C5E", "#C79A86", "#3E5C7A", "#B8B0A0", "#6B3B2A", "#E8C9A0"]) {
      const r = findRecipe(hex, STARTER_SET);
      const whole = r.parts.filter((p) => p.amount >= 1);
      const touch = r.parts.filter((p) => p.amount < 1);
      expect(whole.length).toBeGreaterThanOrEqual(1);
      expect(whole.length).toBeLessThanOrEqual(3);
      expect(touch.length).toBeLessThanOrEqual(1);
      for (const p of whole) expect([1, 2, 3, 4, 5, 6]).toContain(p.amount);
      for (const p of touch) expect(p.amount).toBe(0.25);
      expect(new Set(r.parts.map((p) => p.paintId)).size).toBe(r.parts.length);
    }
  });

  it("reports the result's real distance and quality", () => {
    const r = findRecipe("#7A8C5E", STARTER_SET);
    expect(r.deltaE).toBeCloseTo(de(r.resultHex, "#7A8C5E"), 0);
    expect(findRecipe("#00FF00", { id: "x", name: "x", paints: [paint("red")] }).quality).toBe("cannot-match");
  });

  it("prefers a simpler recipe when it is nearly as close", () => {
    // Slightly off pure white: plain white should win over a fussy tint.
    const r = findRecipe("#F2F2F0", STARTER_SET);
    expect(r.parts).toEqual([{ paintId: "white", amount: 1 }]);
  });

  it("is deterministic", () => {
    const a = findRecipe("#5E7A8C", STUDENT_SET);
    clearRecipeCache();
    const b = findRecipe("#5E7A8C", STUDENT_SET);
    expect(b).toEqual(a);
  });

  it("handles an empty set", () => {
    const r = findRecipe("#808080", { id: "e", name: "e", paints: [] });
    expect(r).toMatchObject({ parts: [], quality: "cannot-match" });
  });

  it("cuts big sets to white, the darkest paint and close hues", () => {
    const t = rgbToOklab(60, 120, 60);
    const kept = usefulPaints(STUDENT_SET.paints, t, 6).map((p) => p.id);
    expect(kept).toHaveLength(6);
    expect(kept).toContain("white");
    expect(kept).toContain("black");
    expect(kept).toContain("phthalo-green");
  });

  it("searches a 12-paint set in full, with one table shared by all targets", () => {
    const targets = ["#777582", "#B8B0A0", "#D9D2C0", "#5E7A8C", "#C79A86", "#2F3B22"];
    for (const hex of targets) findRecipe(hex, STUDENT_SET);
    expect(recipeCacheSize().tables).toBe(1);
    // A grey the old cut-down search matched at ΔE 7.5.
    expect(findRecipe("#777582", STUDENT_SET).quality).toBe("good");
  });

  it("never does much worse with more paints", () => {
    // STUDENT_SET contains STARTER_SET, so a full search can only gain
    // (up to the 2 ΔE it may give away for a simpler recipe).
    for (let i = 0; i < 30; i++) {
      const c = converter("rgb")(`hsl(${(i * 47) % 360}, ${10 + (i % 5) * 15}%, ${20 + (i % 7) * 11}%)`)!;
      const to = (v: number) => Math.round(v * 255).toString(16).padStart(2, "0");
      const hex = `#${to(c.r)}${to(c.g)}${to(c.b)}`;
      expect(findRecipe(hex, STUDENT_SET).deltaE).toBeLessThanOrEqual(findRecipe(hex, STARTER_SET).deltaE + 2.01);
    }
  });

  it("keeps a bounded number of mix tables", () => {
    for (let n = 0; n < 6; n++) {
      const set = { id: `s${n}`, name: "s", paints: STARTER_SET.paints.slice(0, 2 + (n % 4)).map((p) => ({ ...p, hex: n > 3 ? "#123456" : p.hex })) };
      findRecipe("#808080", set);
    }
    expect(recipeCacheSize().tables).toBeLessThanOrEqual(3);
  });
});

describe("buildPalette", () => {
  const cluster = (index: number, rgb: [number, number, number], count: number): Cluster => ({
    index,
    oklab: rgbToOklab(...rgb),
    rgb,
    hex: "#000000",
    count,
  });

  it("merges near-identical clusters, drops empty ones, sorts dark to light", () => {
    const palette = buildPalette(
      [
        cluster(0, [230, 220, 200], 100),
        cluster(1, [40, 60, 40], 300),
        cluster(2, [42, 61, 41], 100),
        cluster(3, [200, 60, 50], 0),
        cluster(4, [120, 140, 180], 50),
      ],
      STARTER_SET,
    );
    expect(palette.map((s) => s.clusters)).toEqual([[1, 2], [4], [0]]);
    expect(palette[0].count).toBe(400);
    for (let i = 1; i < palette.length; i++) expect(palette[i].oklab.l).toBeGreaterThan(palette[i - 1].oklab.l);
    for (const s of palette) expect(s.recipe.parts.length).toBeGreaterThan(0);
  });
});

describe("buildPalette look-alikes", () => {
  const cluster = (index: number, rgb: [number, number, number], count: number): Cluster => ({
    index, oklab: rgbToOklab(...rgb), rgb, hex: "#000000", count,
  });

  it("merges colours under 6 ΔE apart and keeps ones that differ more", () => {
    // About 4.7 ΔE apart: two dark green-greys that look the same.
    expect(buildPalette([cluster(0, [52, 72, 62], 100), cluster(1, [64, 86, 76], 100)], STARTER_SET)).toHaveLength(1);
    // About 7.7 ΔE apart: still told apart.
    expect(buildPalette([cluster(0, [52, 72, 62], 100), cluster(1, [72, 95, 84], 100)], STARTER_SET)).toHaveLength(2);
  });

  it("groups tones into at most maxSwatches mixes, closest first, keeping a far accent", () => {
    const tones = [
      cluster(0, [40, 60, 50], 100), cluster(1, [60, 85, 70], 100), cluster(2, [82, 110, 92], 100),
      cluster(3, [110, 130, 160], 100), cluster(4, [145, 168, 200], 100), cluster(5, [200, 60, 40], 5),
    ];
    const mixes = buildPalette(tones, STARTER_SET, { maxSwatches: 3 });
    expect(mixes).toHaveLength(3);
    expect(mixes.map((m) => m.clusters)).toEqual(expect.arrayContaining([[0, 1, 2], [3, 4], [5]]));
    // Every tone belongs to exactly one mix.
    expect(mixes.flatMap((m) => m.clusters).sort()).toEqual([0, 1, 2, 3, 4, 5]);
    // The cap never adds swatches: without it the six tones stay six.
    expect(groupClusters(tones)).toHaveLength(6);
    for (let max = 1; max <= 6; max++) expect(groupClusters(tones, { maxSwatches: max })).toHaveLength(max);
  });
});

describe("withSwatchColours", () => {
  it("colours merged clusters with their shared swatch", () => {
    const mk = (index: number, rgb: [number, number, number], count: number): Cluster => ({
      index, oklab: rgbToOklab(...rgb), rgb, hex: "#000000", count,
    });
    const clusters = [mk(0, [40, 60, 40], 300), mk(1, [42, 61, 41], 100), mk(2, [230, 220, 200], 0)];
    const palette = buildPalette(clusters, STARTER_SET);
    const coloured = withSwatchColours(clusters, palette);
    expect(coloured[0].hex).toBe(coloured[1].hex);
    expect(coloured[0].hex.toUpperCase()).toBe(palette[0].hex);
    expect(coloured[2]).toBe(clusters[2]);
  });
});

describe("custom paint sets", () => {
  it("adds, renames, recolours and removes paints without mutating", () => {
    const base: PaintSet = createCustomSet(STARTER_SET);
    let s = addPaint(base, "Titanium white", "#ffffff");
    expect(s.paints.at(-1)!.id).toBe("titanium-white");
    s = addPaint(s, "Titanium white", "#fefefe");
    expect(s.paints.at(-1)!.id).toBe("titanium-white-2");
    s = renamePaint(s, "red", "Cadmium red");
    s = setPaintColour(s, "red", "#e03020");
    expect(s.paints.find((p) => p.id === "red")).toMatchObject({ name: "Cadmium red", hex: "#E03020" });
    s = removePaint(s, "black");
    expect(s.paints.some((p) => p.id === "black")).toBe(false);
    expect(base.paints).toHaveLength(5);
    expect(STARTER_SET.paints.find((p) => p.id === "red")!.name).toBe("Primary red");
    expect(() => addPaint(s, "Bad", "red")).toThrow();
  });

  it("parsePaintSet accepts a saved set and drops bad paints", () => {
    const saved = JSON.parse(JSON.stringify(STARTER_SET));
    saved.paints.push({ id: "bad", name: "Bad", hex: "red" }, { id: "white", name: "Dup", hex: "#FFFFFF" }, null);
    const set = parsePaintSet(saved)!;
    expect(set.paints.map((p) => p.id)).toEqual(STARTER_SET.paints.map((p) => p.id));
    expect(parsePaintSet("nope")).toBeNull();
    expect(parsePaintSet({ id: "x", name: "x" })).toBeNull();
  });
});

describe("recipe words", () => {
  it("uses the last word of each paint name, or the full name when two clash", () => {
    const names = shortPaintNames(STUDENT_SET.paints);
    expect(names.get("yellow")).toBe("primary yellow");
    expect(names.get("ochre")).toBe("ochre");
    expect(names.get("white")).toBe("white");
    expect(names.get("blue")).toBe("ultramarine blue");
    expect(names.get("cerulean")).toBe("cerulean blue");
    expect(names.get("water")).toBe("water");
  });

  it("writes parts and a touch", () => {
    const names = shortPaintNames(STARTER_SET.paints);
    const text = recipeText(
      { parts: [{ paintId: "yellow", amount: 2 }, { paintId: "blue", amount: 1 }, { paintId: "red", amount: 0.25 }], resultHex: "#4E6B44", deltaE: 2, quality: "good" },
      names,
    );
    expect(text).toBe("2 yellow · 1 blue · touch of red");
  });
});

describe("built-in sets", () => {
  it("have unique ids, valid colours, a white and a black", () => {
    for (const set of BUILT_IN_SETS) {
      const ids = set.paints.map((p) => p.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const p of set.paints) expect(isValidHex(p.hex)).toBe(true);
      expect(ids).toContain("white");
      expect(ids).toContain("black");
    }
  });

  it("give every paint its own short name", () => {
    for (const set of [EXTENDED_SET, HIMI_GOUACHE_SET]) {
      const short = shortPaintNames(set.paints);
      const names = set.paints.map((p) => short.get(p.id));
      expect(new Set(names).size).toBe(names.length);
    }
    expect(shortPaintNames(EXTENDED_SET.paints).get("naphthol-red")).toBe("red");
  });

  it("mix greens and greys from the 17 gouache paints", () => {
    for (const hex of ["#557239", "#83A775", "#777582", "#D8D5C9"]) {
      const r = findRecipe(hex, HIMI_GOUACHE_SET);
      expect(r.quality).not.toBe("cannot-match");
      expect(r.parts.length).toBeGreaterThan(0);
    }
  });
});
