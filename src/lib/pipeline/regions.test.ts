import { describe, expect, it } from "vitest";
import { rgbToOklab } from "./colour";
import { cleanRegions, connectedComponents, majorityFilter } from "./regions";
import { labelsFrom } from "./testUtils";
import type { Cluster } from "./types";

function cluster(index: number, r: number, g: number, b: number): Cluster {
  return { index, oklab: rgbToOklab(r, g, b), rgb: [r, g, b], hex: "", count: 0 };
}

describe("majorityFilter", () => {
  it("removes an isolated pixel", () => {
    const out = majorityFilter(labelsFrom(["000", "010", "000"]));
    expect([...out.labels]).toEqual(new Array(9).fill(0));
  });

  it("keeps straight edges", () => {
    const map = labelsFrom(["0011", "0011", "0011", "0011"]);
    expect(majorityFilter(map).labels).toEqual(map.labels);
  });
});

describe("connectedComponents", () => {
  it("is 4-connected: diagonal neighbours are separate", () => {
    const { count } = connectedComponents(labelsFrom(["10", "01"]));
    expect(count).toBe(4);
  });

  it("joins orthogonal neighbours", () => {
    const { ids, count } = connectedComponents(labelsFrom(["0011", "0111"]));
    expect(count).toBe(2);
    expect(ids[1]).toBe(ids[4]);
  });
});

describe("cleanRegions", () => {
  // Dark red (0) | light red (1) | blue (2), each 20 wide; a 4x4 patch of
  // light red sits inside the blue half, next to nothing but blue.
  const clusters = [cluster(0, 120, 0, 0), cluster(1, 200, 40, 40), cluster(2, 0, 0, 200)];
  const rows = Array.from({ length: 20 }, (_, y) =>
    Array.from({ length: 60 }, (_, x) => {
      if (x >= 40 && x < 44 && y >= 8 && y < 12) return "1";
      return x < 20 ? "0" : x < 40 ? "1" : "2";
    }).join(""),
  );
  const map = labelsFrom(rows);

  it("keeps big regions and reports their geometry", () => {
    const { regions } = cleanRegions(map, clusters, 0);
    expect(regions).toHaveLength(3); // the patch touches the light red stripe
    const left = regions.find((r) => r.cluster === 0)!;
    expect(left.area).toBe(400);
    expect(left.bbox).toEqual({ x: 0, y: 0, width: 20, height: 20 });
    expect(left.centroid).toEqual({ x: 10, y: 10 });
  });

  it("merges small regions into the most similar neighbour", () => {
    // An isolated speck of dark red inside blue, bordering light red.
    const speck = labelsFrom(
      Array.from({ length: 20 }, (_, y) =>
        Array.from({ length: 40 }, (_, x) =>
          x >= 20 && x < 24 && y >= 8 && y < 12 ? "0" : x < 20 ? "1" : "2",
        ).join(""),
      ),
    );
    // 16 px = 2% of 800 px; threshold 3% removes it.
    const { regions, labels } = cleanRegions(speck, clusters, 3, { keepDistinct: Infinity });
    expect(regions).toHaveLength(2);
    // Dark red is closer to light red than to blue.
    expect(labels[9 * 40 + 21]).toBe(1);
  });

  it("keeps a small region that stands out from all its neighbours", () => {
    // 4x4 dark red speck fully inside blue.
    const speck = labelsFrom(
      Array.from({ length: 20 }, (_, y) =>
        Array.from({ length: 40 }, (_, x) => (x >= 20 && x < 24 && y >= 8 && y < 12 ? "0" : "2")).join(""),
      ),
    );
    // 16 px = 2%; threshold 3%, keepable from 3% * 0.5 = 1.5%.
    const kept = cleanRegions(speck, clusters, 3, { keepDistinct: 0.05, keepMinShare: 0.5 });
    expect(kept.regions).toHaveLength(2);
    // Too small to keep: under keepMinShare of the threshold.
    const gone = cleanRegions(speck, clusters, 3, { keepDistinct: 0.05, keepMinShare: 0.9 });
    expect(gone.regions).toHaveLength(1);
  });

  it("leaves no region under the minimum size", () => {
    const { regions, regionMap } = cleanRegions(map, clusters, 5);
    const n = map.width * map.height;
    for (const r of regions) expect(r.area).toBeGreaterThanOrEqual(0.05 * n);
    expect(regions.reduce((s, r) => s + r.area, 0)).toBe(n);
    for (let p = 0; p < n; p++) expect(regionMap[p]).toBeLessThan(regions.length);
  });

  it("keeps a single region even if it is below the threshold", () => {
    const { regions } = cleanRegions(labelsFrom(["00", "00"]), clusters, 200);
    expect(regions).toHaveLength(1);
  });

  it("is deterministic", () => {
    const a = cleanRegions(map, clusters, 1);
    const b = cleanRegions(map, clusters, 1);
    expect(a.regionMap).toEqual(b.regionMap);
    expect(a.regions).toEqual(b.regions);
  });
});
