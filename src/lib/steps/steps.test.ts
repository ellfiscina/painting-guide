import { describe, expect, it } from "vitest";
import { converter, formatHex } from "culori";
import type { Region } from "@/lib/pipeline/types";
import type { Swatch } from "@/lib/paint/palette";
import { STARTER_SET, watercolourSet } from "@/lib/paint/paints";
import { applyRenames, relocateStep, stepMark, buildSteps, colourName, highlightLayers, renderLayers, stepColour, swatchNames, type Medium } from ".";

const toOklab = converter("oklab");

/** A swatch for cluster `i` with the given hex. */
function swatch(i: number, hex: string): Swatch {
  const c = toOklab(hex)!;
  return {
    id: String(i),
    clusters: [i],
    hex: formatHex(hex)!.toUpperCase(),
    oklab: { l: c.l, a: c.a, b: c.b },
    count: 0,
    recipe: { parts: [], resultHex: hex, deltaE: 0, quality: "good" },
  };
}

/** One region per cluster with the given area; `top` marks regions touching the top edge. */
function regions(areas: number[], top: number[] = []): Region[] {
  return areas.map((area, i) => ({
    id: i,
    cluster: i,
    area,
    bbox: { x: 0, y: top.includes(i) ? 0 : 10, width: 10, height: 10 },
    centroid: { x: 5, y: 15 },
  }));
}

// Dark to light, as buildPalette sorts them.
const palette = [
  swatch(0, "#1E2A1C"), // dark green
  swatch(1, "#3C5A2E"), // deep green
  swatch(2, "#6E7F3A"), // mid olive
  swatch(3, "#8FA6C8"), // light blue (sky)
  swatch(4, "#B9C9DE"), // pale blue
  swatch(5, "#FFFDF0"), // near white, small: a highlight
];

const paintIds = (medium: Medium, areas: number[], top: number[] = []) =>
  buildSteps(regions(areas, top), palette, medium)
    .filter((s) => s.kind !== "sketch")
    .map((s) => s.colourIds.join("+"));

describe("buildSteps", () => {
  it("always starts with the sketch", () => {
    for (const m of ["acrylic", "watercolour"] as Medium[]) {
      const steps = buildSteps(regions([20, 20, 20, 20, 15, 2]), palette, m);
      expect(steps[0]).toMatchObject({ kind: "sketch", index: 0, colourIds: [], regionIds: [] });
      steps.forEach((s, i) => expect(s.index).toBe(i));
    }
  });

  it("opaque: big masses first, then darks, mids, lights, highlights last", () => {
    // Sky (3) and dark green (0) are the biggest; olive (2) is the third mass only above 15%.
    expect(paintIds("acrylic", [30, 10, 8, 40, 9, 3])).toEqual(["3", "0", "1", "2", "4", "5"]);
    expect(paintIds("oil", [30, 10, 16, 40, 6, 2])).toEqual(["3", "0", "2", "1", "4", "5"]);
  });

  it("opaque: a region touching the top edge wins a near-tie for the masses", () => {
    expect(paintIds("gouache", [30, 10, 8, 29, 20, 3])[0]).toBe("0");
    expect(paintIds("gouache", [30, 10, 8, 29, 20, 3], [3])[0]).toBe("3");
  });

  it("watercolour: reserve highlights first, then light to dark", () => {
    const steps = buildSteps(regions([20, 20, 20, 20, 17, 3]), palette, "watercolour");
    expect(steps[1]).toMatchObject({ kind: "reserve", colourIds: ["5"], regionIds: [5] });
    expect(steps.slice(2).map((s) => s.colourIds[0])).toEqual(["4", "3", "2", "1", "0"]);
    expect(steps.slice(2).every((s) => s.kind === "paint")).toBe(true);
  });

  it("watercolour: a big white area is painted around, not reserved as a highlight", () => {
    const steps = buildSteps(regions([20, 20, 20, 10, 10, 20]), palette, "watercolour");
    expect(steps.some((s) => s.kind === "reserve")).toBe(false);
  });

  it("merges a tiny colour into the step nearest in lightness", () => {
    // Olive (2) covers 1% and sits nearest to deep green (1) in lightness.
    const pal = [...palette, swatch(6, "#F5E6A0")]; // 7 colours
    const steps = buildSteps(regions([30, 20, 1, 20, 15, 3, 11]), pal, "acrylic");
    const withOlive = steps.find((s) => s.colourIds.includes("2"))!;
    expect(withOlive.colourIds).toContain("1");
    expect(withOlive.regionIds).toEqual([1, 2]);
  });

  it("keeps at least 5 steps: tiny colours are not merged below that", () => {
    const steps = buildSteps(regions([90, 1, 1, 1, 1, 1].map((x) => x * 10)), palette, "acrylic");
    expect(steps.filter((s) => s.kind !== "sketch").length).toBeGreaterThanOrEqual(5);
  });

  it("caps opaque paint steps at 9", () => {
    const hexes = ["#101010", "#202A20", "#303A50", "#404040", "#505A30", "#606060", "#707A90", "#808080",
      "#90A060", "#A0A0A0", "#B0B0C0", "#C0C0C0", "#D0C0A0", "#E0E0E0"];
    const pal = hexes.map((h, i) => swatch(i, h));
    const steps = buildSteps(regions(hexes.map(() => 7)), pal, "acrylic");
    const paint = steps.filter((s) => s.kind !== "sketch");
    expect(paint.length).toBe(9);
    // Every colour is painted exactly once.
    expect(paint.flatMap((s) => s.colourIds).sort()).toEqual(pal.map((s) => s.id).sort());
  });

  it("names steps by colour and keeps names unique", () => {
    const pal = [swatch(0, "#3C5A2E"), swatch(1, "#3D5B2F"), swatch(2, "#8FA6C8")];
    const steps = buildSteps(regions([30, 30, 40]), pal, "acrylic", { tinyShare: 0 });
    const names = steps.map((s) => s.name);
    expect(names[0]).toBe("Sketch");
    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain("Deep green, darker");
    expect(names).toContain("Deep green, lighter");
  });

  it("watercolour: reserves only near-white colours, not a small pale peach", () => {
    const pal = [...palette.slice(0, 5), swatch(5, "#E7B396")];
    const steps = buildSteps(regions([20, 20, 20, 20, 17, 3]), pal, "watercolour");
    expect(steps.some((s) => s.kind === "reserve")).toBe(false);
    expect(steps.find((s) => s.colourIds.includes("5"))!.kind).toBe("paint");
  });

  it("opaque: a sky split over several colours is painted first, as one mass", () => {
    // Sky: light blue 14% + pale blue 7%, both touching the top. Dark green is the biggest colour.
    expect(paintIds("acrylic", [40, 20, 16, 14, 7, 3], [0, 3, 4]).slice(0, 3)).toEqual(["3", "4", "0"]);
  });

  it("opaque: a dark colour touching the top edge is not sky", () => {
    expect(paintIds("acrylic", [40, 20, 16, 14, 7, 3], [0])[0]).toBe("0");
    // No light colour touches the top: masses are by size only, each at least 15%.
    expect(paintIds("acrylic", [40, 20, 16, 14, 7, 3], [0]).slice(0, 3)).toEqual(["0", "1", "2"]);
  });

  it("opaque: a second colour under 15% is not a big mass", () => {
    // Olive is the second biggest at 8%: after the first mass come darks, mids, lights.
    expect(paintIds("acrylic", [5, 4, 8, 70, 6, 3].map((x) => x * 1))).toEqual(["3", "0", "1", "2", "4", "5"]);
  });

  it("keeps a tiny colour that stands out in its own step", () => {
    const pal = [...palette, swatch(6, "#C42A2A")]; // a small red berry
    const steps = buildSteps(regions([30, 20, 10, 20, 15, 3, 1]), pal, "acrylic");
    expect(steps.find((s) => s.colourIds.includes("6"))!.colourIds).toEqual(["6"]);
  });

  it("is deterministic", () => {
    const a = buildSteps(regions([20, 20, 20, 20, 17, 3]), palette, "acrylic");
    const b = buildSteps(regions([20, 20, 20, 20, 17, 3]), palette, "acrylic");
    expect(a).toEqual(b);
  });
});

describe("colourName", () => {
  it.each([
    ["#B9D3F0", "Pale blue"],
    ["#1F4FA8", "Deep blue"],
    ["#2E5E2A", "Deep green"],
    ["#0E1A0C", "Dark green-grey"],
    ["#5E6676", "Deep blue-grey"],
    ["#14381A", "Dark green"],
    ["#9DBB3C", "Light yellow-green"],
    ["#C8962E", "Mid ochre"],
    ["#E8792A", "Mid orange"],
    ["#C42A2A", "Deep red"],
    ["#F2A6C0", "Light pink"],
    ["#6A3D8F", "Deep violet"],
    ["#6B4A30", "Deep brown"],
    ["#808080", "Mid grey"],
    ["#FFFFFF", "White"],
    ["#000000", "Black"],
  ])("%s is %s", (hex, name) => {
    expect(colourName(hex)).toBe(name);
  });
});

describe("renderLayers", () => {
  const regs = [0, 1, 2, 3, 4, 5].map((id) => ({ id, fill: `M${id} 0Z`, d: `M${id} 1Z`, hex: palette[id].hex }));
  const frame = { width: 100, height: 50, sketch: "M0 0L10 10" };

  it("shows only the sketch on the sketch step", () => {
    const steps = buildSteps(regions([30, 10, 8, 40, 9, 3]), palette, "acrylic");
    const scene = renderLayers(steps, regs, 0, frame);
    expect(scene.paths).toHaveLength(1);
    expect(scene.paths[0]).toMatchObject({ key: "sketch", d: "M0 0L10 10", fill: "none" });
  });

  it("fills done steps, fills and outlines the current one, pencils future ones", () => {
    const steps = buildSteps(regions([30, 10, 8, 40, 9, 3]), palette, "acrylic");
    const current = 3;
    const scene = renderLayers(steps, regs, current, frame);
    for (const st of steps.slice(1)) {
      const mine = scene.paths.filter((p) => p.key.startsWith(`${st.id}#`));
      if (st.index < current) {
        expect(mine.map((p) => p.state)).toEqual(["done"]);
        expect(mine[0].fill).toBe(palette[Number(st.colourIds[0])].hex);
      } else if (st.index === current) {
        const outline = mine.find((p) => p.fill === "none")!;
        expect(outline).toMatchObject({ stroke: "#C4553A", strokeWidth: 3 });
        expect(outline.strokeDasharray).toBeTruthy();
        expect(mine.some((p) => p.fill !== "none")).toBe(true);
      } else {
        expect(mine).toHaveLength(1);
        expect(mine[0]).toMatchObject({ state: "future", fill: "none", strokeWidth: 1 });
      }
    }
    // Outlines of the current step are drawn last, on top.
    expect(scene.paths.at(-1)!.stroke).toBe("#C4553A");
  });

  it("keeps reserved areas white and marked with a dashed line after their step", () => {
    const steps = buildSteps(regions([20, 20, 20, 20, 17, 3]), palette, "watercolour");
    const scene = renderLayers(steps, regs, 4, frame);
    const reserve = scene.paths.filter((p) => p.key.startsWith("reserve:"));
    expect(reserve.find((p) => p.fill !== "none")).toMatchObject({ state: "done", fill: "#FFFFFF" });
    const mark = reserve.find((p) => p.fill === "none")!;
    expect(mark.strokeDasharray).toBeTruthy();
    expect(mark.stroke).not.toBe("#C4553A");
  });
});

describe("watercolourSet", () => {
  it("swaps white paint for water and keeps the colours", () => {
    const set = watercolourSet(STARTER_SET);
    expect(set.paints.map((p) => p.id)).toEqual(["water", "yellow", "red", "blue", "black"]);
    expect(set.id).not.toBe(STARTER_SET.id);
  });
});

describe("highlightLayers", () => {
  const regs = [0, 1, 2].map((id) => ({
    id, fill: `M${id} 0Z`, d: `M${id} 1Z`, hex: "#3C5A2E", swatchId: id === 2 ? "b" : "a",
  }));
  const frame = { width: 100, height: 50 };

  it("draws every block in full when nothing is picked", () => {
    const scene = highlightLayers(regs, null, frame);
    expect(scene.paths.map((p) => p.fill)).toEqual(["#3C5A2E", "#3C5A2E", "#3C5A2E"]);
  });

  it("fades the other colours and outlines the picked one in the accent", () => {
    const scene = highlightLayers(regs, "b", frame);
    const fills = scene.paths.filter((p) => p.fill !== "none");
    expect(fills.find((p) => p.key === "2")!.fill).toBe("#3C5A2E");
    const faded = fills.find((p) => p.key === "0")!.fill;
    expect(faded).not.toBe("#3C5A2E");
    // Faded towards white: every channel is lighter.
    expect(parseInt(faded.slice(1, 3), 16)).toBeGreaterThan(0x3c);
    const last = scene.paths.at(-1)!;
    expect(last).toMatchObject({ key: "2:outline", stroke: "#C4553A", fill: "none" });
    expect(last.strokeDasharray).toBeTruthy();
  });

  it("can draw only the picked colour, on a clear background, with no ink edges", () => {
    const scene = highlightLayers(regs, "a", frame, { pickedOnly: true, lineWidth: 0 });
    expect(scene.background).toBe("transparent");
    expect(scene.paths.map((p) => p.key)).toEqual(["0", "1", "0:outline", "1:outline"]);
  });
});

describe("swatchNames", () => {
  it("names each swatch and tells apart those that share a name", () => {
    const names = swatchNames([swatch(0, "#3C5A2E"), swatch(1, "#3E5C30"), swatch(2, "#8FA6C8")]);
    expect(names.get("2")).toBe(colourName("#8FA6C8"));
    expect(names.get("0")).not.toBe(names.get("1"));
    expect(new Set(names.values()).size).toBe(3);
  });
});

describe("applyRenames", () => {
  const steps = buildSteps(regions([30, 10, 8, 40, 9, 3]), palette, "acrylic");
  const paint = steps.find((s) => s.kind === "paint")!;
  const renames = { [paint.id]: { name: "Sky", colour: stepColour(paint, palette)! } };

  it("keeps a name on its step", () => {
    expect(applyRenames(steps, palette, renames).get(paint.id)).toBe("Sky");
  });

  it("moves a name to the step with the nearest colour after a rebuild", () => {
    // Same colours, new cluster numbering: every step id changes.
    const shifted = palette.map((s, i) => ({ ...s, id: String(i + 10), clusters: [i + 10] }));
    const regs = regions([30, 10, 8, 40, 9, 3]).map((r) => ({ ...r, cluster: r.cluster + 10 }));
    const rebuilt = buildSteps(regs, shifted, "acrylic");
    const names = applyRenames(rebuilt, shifted, renames);
    const named = rebuilt.find((s) => names.get(s.id) === "Sky")!;
    expect(named).toBeDefined();
    expect(stepColour(named, shifted)).toEqual(stepColour(paint, palette));
  });

  it("drops a name when no step is close in colour", () => {
    const far = { x: { name: "Moon", colour: { l: 0.5, a: 0.3, b: -0.3 } } };
    expect(applyRenames(steps, palette, far).size).toBe(0);
  });
});

describe("relocateStep", () => {
  const steps = buildSteps(regions([30, 10, 8, 40, 9, 3]), palette, "acrylic");
  const at = steps.findIndex((s, i) => i >= 2 && s.kind === "paint");
  const mark = stepMark(steps, palette, at)!;

  it("keeps the index when the steps are unchanged", () => {
    expect(relocateStep(steps, palette, mark)).toBe(at);
  });

  it("follows the colour when the steps are rebuilt in another order", () => {
    // A newer version puts the sketch's neighbour last: same colours, new order.
    const moved = [steps[0], ...steps.slice(2), steps[1]].map((s, i) => ({ ...s, index: i }));
    const found = relocateStep(moved, palette, mark);
    expect(stepColour(moved[found], palette)).toEqual(mark.colour);
  });

  it("stays within the list when nothing matches", () => {
    const far = { ...mark, index: 99, colour: { l: 0.5, a: 0.3, b: -0.3 } };
    expect(relocateStep(steps, palette, far)).toBe(steps.length - 1);
  });

  it("returns to the sketch by kind", () => {
    expect(relocateStep(steps, palette, stepMark(steps, palette, 0)!)).toBe(0);
  });
});
