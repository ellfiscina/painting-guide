import { describe, expect, it } from "vitest";
import { lightnessRange, valueBands, valueMap, valueMinArea, valueStep, VALUE_MAP_DARK } from "./values";
import { makeImage, pixel } from "./testUtils";
import type { Cluster } from "./types";

const c = (index: number, l: number, count: number): Cluster => ({
  index,
  oklab: { l, a: 0, b: 0 },
  rgb: [0, 0, 0],
  hex: "",
  count,
});

describe("valueBands", () => {
  it("classifies by lightness", () => {
    const v = valueBands([c(0, 0.2, 10), c(1, 0.55, 10), c(2, 0.85, 10)]);
    expect(v.map((x) => x.band)).toEqual(["dark", "mid", "light"]);
  });

  it("uses configurable thresholds", () => {
    const v = valueBands([c(0, 0.2, 10), c(1, 0.55, 10)], { darkBelow: 0.3, lightFrom: 0.5 });
    expect(v.map((x) => x.band)).toEqual(["dark", "light"]);
  });

  it("flags a small lightest cluster as a highlight", () => {
    const v = valueBands([c(0, 0.3, 500), c(1, 0.6, 470), c(2, 0.95, 30)]);
    expect(v.map((x) => x.highlight)).toEqual([false, false, true]);
    expect(v[2].coverage).toBeCloseTo(0.03);
  });

  it("does not flag a large light area", () => {
    const v = valueBands([c(0, 0.3, 500), c(1, 0.95, 500)]);
    expect(v.some((x) => x.highlight)).toBe(false);
  });

  it("does not flag a small cluster that is not light", () => {
    const v = valueBands([c(0, 0.3, 980), c(1, 0.6, 20)]);
    expect(v.some((x) => x.highlight)).toBe(false);
  });

  it("keeps total highlight coverage under the limit", () => {
    const v = valueBands([c(0, 0.3, 920), c(1, 0.8, 40), c(2, 0.9, 20), c(3, 0.97, 20)]);
    expect(v.map((x) => x.highlight)).toEqual([false, false, true, true]);
  });

  it("ignores empty clusters", () => {
    const v = valueBands([c(0, 0.3, 980), c(1, 0.9, 20), c(2, 0.99, 0)]);
    expect(v.map((x) => x.highlight)).toEqual([false, true, false]);
  });
});

describe("valueMap", () => {
  it("stretches a low-contrast image to the full scale", () => {
    // A dim gradient: every column is dark grey, but the study still spans dark to white.
    const img = makeImage(100, 20, (x) => {
      const g = 30 + Math.round(x * 0.5);
      return [g, g, g];
    });
    const out = valueMap(img, { blur: 0 });
    expect(pixel(out, 2, 10)[0]).toBe(VALUE_MAP_DARK);
    expect(pixel(out, 97, 10)[0]).toBe(255);
    const greys = new Set<number>();
    for (let x = 0; x < 100; x++) greys.add(pixel(out, x, 10)[0]);
    expect(greys.size).toBe(5);
  });

  it("bands clusters on the study's scale when given its range", () => {
    // A dark photo: every cluster is "dark" by fixed lightness.
    const cs = [c(0, 0.1, 50), c(1, 0.2, 30), c(2, 0.3, 20)];
    expect(valueBands(cs).map((v) => v.band)).toEqual(["dark", "dark", "dark"]);
    const range = { lo: 0.1, hi: 0.3 };
    expect(valueStep(0.1, range, 5)).toBe(0);
    expect(valueStep(0.3, range, 5)).toBe(4);
    expect(valueBands(cs, {}, range).map((v) => v.band)).toEqual(["dark", "mid", "light"]);
  });

  it("lightnessRange matches the study", () => {
    const img = makeImage(100, 20, (x) => [30 + x, 30 + x, 30 + x]);
    const r = lightnessRange(img, { blur: 0 });
    expect(r.lo).toBeLessThan(r.hi);
  });

  it("gives two steps for a notan", () => {
    const img = makeImage(40, 10, (x) => (x < 20 ? [20, 20, 20] : [240, 240, 240]));
    const out = valueMap(img, { levels: 2 });
    const greys = new Set<number>();
    for (let i = 0; i < out.data.length; i += 4) greys.add(out.data[i]);
    expect(greys.size).toBe(2);
  });

  it("merges value specks into big masses", () => {
    // Light ground with scattered 4 x 4 dark specks (leaf litter): the notan is one light mass.
    const img = makeImage(100, 100, (x, y) => (x < 30 ? [20, 20, 20] : x % 12 < 4 && y % 12 < 4 ? [20, 20, 20] : [230, 230, 230]));
    const out = valueMap(img, { levels: 2, blur: 0 });
    let darkOnGround = 0;
    for (let y = 0; y < 100; y++) for (let x = 35; x < 100; x++) if (pixel(out, x, y)[0] === VALUE_MAP_DARK) darkOnGround++;
    expect(darkOnGround).toBe(0);
    // With the clean-up off, the specks stay.
    const raw = valueMap(img, { levels: 2, blur: 0, minAreaPercent: 0 });
    expect(pixel(raw, 37, 1)[0]).toBe(VALUE_MAP_DARK);
  });

  it("keeps a small, much lighter patch in five values (a moon)", () => {
    // Dark sky with a 6 x 6 moon (0.36 %, small enough to be merged if it were a mid grey).
    const img = makeImage(100, 100, (x, y) =>
      x >= 47 && x < 53 && y >= 20 && y < 26 ? [250, 250, 250] : y < 60 ? [40, 40, 60] : [120, 120, 120]);
    const five = valueMap(img, { blur: 0, clip: 0 });
    expect(pixel(five, 50, 22)[0]).toBe(255);
    const notan = valueMap(img, { levels: 2, blur: 0, clip: 0, minAreaPercent: 1 });
    expect(pixel(notan, 50, 22)[0]).toBe(VALUE_MAP_DARK);
  });

  it("valueMinArea keeps bigger masses with fewer greys", () => {
    expect(valueMinArea(2)).toBeGreaterThan(valueMinArea(3));
    expect(valueMinArea(3)).toBeGreaterThan(valueMinArea(5));
  });
});
