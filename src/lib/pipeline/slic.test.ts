import { describe, expect, it } from "vitest";
import { slic } from "./slic";
import { createRng } from "./rng";
import { makeImage, pixel } from "./testUtils";

describe("slic", () => {
  it("makes roughly one cell per size x size block", () => {
    const img = makeImage(60, 40, () => [128, 128, 128]);
    const s = slic(img, { size: 10 });
    expect(s.count).toBe(24);
    expect(new Set(s.labels).size).toBeLessThanOrEqual(24);
  });

  it("keeps cell borders on a sharp colour edge", () => {
    // Edge at x = 25, off the 10 px grid.
    const img = makeImage(60, 40, (x) => (x < 25 ? [200, 40, 40] : [40, 40, 200]));
    const s = slic(img, { size: 10 });
    for (let y = 0; y < 40; y++) {
      expect(pixel(s.image, 24, y)).toEqual([200, 40, 40]);
      expect(pixel(s.image, 25, y)).toEqual([40, 40, 200]);
    }
  });

  it("flattens noise inside cells and is deterministic", () => {
    const rng = createRng(2);
    const img = makeImage(50, 50, () => [100 + rng() * 40, 100, 100]);
    const a = slic(img, { size: 10 });
    const b = slic(img, { size: 10 });
    expect(a.labels).toEqual(b.labels);
    const distinct = new Set<number>();
    for (let i = 0; i < 2500; i++) distinct.add(a.image.data[i * 4]);
    expect(distinct.size).toBeLessThanOrEqual(a.count);
  });
});
