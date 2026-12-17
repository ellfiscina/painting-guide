import { describe, expect, it } from "vitest";
import { chaikin, marchingSquares, ringsToPath, simplifyRing, traceOutlines, type Point } from "./outlines";
import { connectedComponents } from "./regions";
import { labelsFrom } from "./testUtils";

const area = (ring: Point[]) =>
  Math.abs(ring.reduce((s, p, i) => {
    const q = ring[(i + 1) % ring.length];
    return s + p.x * q.y - q.x * p.y;
  }, 0)) / 2;

function regionsOf(rows: string[]) {
  const map = labelsFrom(rows);
  const { ids, count } = connectedComponents(map);
  return { ids, count, width: map.width, height: map.height };
}

describe("marchingSquares", () => {
  it("traces one closed ring around a square region", () => {
    const { ids, count, width, height } = regionsOf(["00000", "01110", "01110", "01110", "00000"]);
    const rings = marchingSquares(ids, width, height, count);
    const inner = rings[ids[6]];
    expect(inner).toHaveLength(1);
    // Pixel square 3x3 from (1,1) to (4,4), with corners cut at 45°.
    expect(area(inner[0])).toBeCloseTo(9 - 0.5);
    for (const p of inner[0]) {
      expect(p.x).toBeGreaterThanOrEqual(1);
      expect(p.x).toBeLessThanOrEqual(4);
    }
  });

  it("gives a region with a hole two rings", () => {
    const { ids, count, width, height } = regionsOf(["00000", "01110", "01010", "01110", "00000"]);
    const rings = marchingSquares(ids, width, height, count);
    expect(rings[ids[6]]).toHaveLength(2);
  });

  it("traces the image border for a region that fills the image", () => {
    const { ids, count, width, height } = regionsOf(["000", "000"]);
    const [ring] = marchingSquares(ids, width, height, count)[0];
    expect(area(ring)).toBeCloseTo(6 - 0.5);
  });

  it("keeps diagonal pixels of one label apart (4-connected)", () => {
    const { ids, count, width, height } = regionsOf(["10", "01"]);
    const rings = marchingSquares(ids, width, height, count);
    expect(count).toBe(4);
    for (const r of rings) expect(r).toHaveLength(1);
  });
});

describe("simplifyRing and chaikin", () => {
  const square = [
    { x: 0, y: 0 }, { x: 5, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 5 },
    { x: 10, y: 10 }, { x: 5, y: 10 }, { x: 0, y: 10 }, { x: 0, y: 5 },
  ];

  it("drops collinear points", () => {
    expect(simplifyRing(square, 0.5)).toHaveLength(4);
  });

  it("doubles the point count per Chaikin iteration", () => {
    const sq = simplifyRing(square, 0.5);
    expect(chaikin(sq, 1)).toHaveLength(8);
    expect(chaikin(sq, 2)).toHaveLength(16);
  });

  it("caps Chaikin cuts on long segments", () => {
    const big: Point[] = [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 400 }, { x: 0, y: 400 }];
    expect(chaikin(big, 1)[0]).toEqual({ x: 100, y: 0 });
    const [a, b] = chaikin(big, 1, 3);
    expect(a.x).toBeCloseTo(3);
    expect(b.x).toBeCloseTo(397);
  });

  it("writes closed SVG paths", () => {
    expect(ringsToPath([[{ x: 0, y: 0 }, { x: 1.234, y: 0 }, { x: 1, y: 1 }]])).toBe("M0 0L1.23 0L1 1Z");
  });
});

describe("traceOutlines", () => {
  it("returns a smoothed path per region", () => {
    const rows = Array.from({ length: 20 }, (_, y) =>
      Array.from({ length: 20 }, (_, x) => ((x - 10) ** 2 + (y - 10) ** 2 < 40 ? "1" : "0")).join(""),
    );
    const { ids, count, width, height } = regionsOf(rows);
    const regions = Array.from({ length: count }, (_, id) => ({ id }));
    const outlines = traceOutlines(ids, width, height, regions, { tolerance: 1 });
    expect(outlines).toHaveLength(2);
    for (const o of outlines) expect(o.d).toMatch(/^M[\d. L]+Z/);
    // Background has the outer border and the disc as a hole.
    expect(outlines[ids[0]].rings).toHaveLength(2);
    const disc = outlines[ids[10 * 20 + 10]].rings[0];
    expect(area(disc)).toBeGreaterThan(100);
    expect(area(disc)).toBeLessThan(140);
  });
});
