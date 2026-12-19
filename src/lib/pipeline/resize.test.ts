import { describe, expect, it } from "vitest";
import { enlarge, shrink } from "./resize";
import { makeImage, pixel } from "./testUtils";

describe("shrink / enlarge", () => {
  it("averages whole boxes and keeps partial boxes at the edges", () => {
    const img = makeImage(7, 4, (x) => (x % 2 ? [200, 0, 0] : [0, 0, 100]));
    const s = shrink(img, 2);
    expect([s.width, s.height]).toEqual([4, 2]);
    expect(pixel(s, 0, 0)).toEqual([100, 0, 50]);
    // The last column of boxes holds only x = 6 (even): pure blue.
    expect(pixel(s, 3, 1)).toEqual([0, 0, 100]);
  });

  it("returns the image's own size and colours for a flat image", () => {
    const img = makeImage(10, 7, () => [12, 34, 56]);
    const back = enlarge(shrink(img, 3), 3, 10, 7);
    expect([back.width, back.height]).toEqual([10, 7]);
    for (let y = 0; y < 7; y++) for (let x = 0; x < 10; x++) expect(pixel(back, x, y)).toEqual([12, 34, 56]);
  });

  it("keeps an edge in place", () => {
    const img = makeImage(30, 6, (x) => (x < 15 ? [0, 0, 0] : [255, 255, 255]));
    const back = enlarge(shrink(img, 3), 3, 30, 6);
    expect(pixel(back, 10, 3)[0]).toBe(0);
    expect(pixel(back, 19, 3)[0]).toBe(255);
    // Half-way across the edge, between x = 14 and 15.
    expect(pixel(back, 14, 3)[0]).toBeLessThan(128);
    expect(pixel(back, 15, 3)[0]).toBeGreaterThan(127);
  });
});
