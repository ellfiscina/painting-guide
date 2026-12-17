import { describe, expect, it } from "vitest";
import { rgbToOklab } from "./colour";
import { groupClusters, sketchRegions } from "./sketch";
import { labelsFrom } from "./testUtils";
import type { Cluster } from "./types";

function cluster(index: number, r: number, g: number, b: number, count = 1): Cluster {
  return { index, oklab: rgbToOklab(r, g, b), rgb: [r, g, b], hex: "", count };
}

// Two greens close together, one beige far away.
const clusters = [
  cluster(0, 70, 110, 50, 10),
  cluster(1, 80, 120, 55, 30),
  cluster(2, 210, 195, 175, 5),
];

describe("groupClusters", () => {
  it("groups similar colours and keeps distinct ones apart", () => {
    const { groupOf, groups } = groupClusters(clusters, 0.1);
    expect(groups).toHaveLength(2);
    expect(groupOf[0]).toBe(groupOf[1]);
    expect(groupOf[2]).not.toBe(groupOf[0]);
    expect(groups[groupOf[0]].count).toBe(40);
  });

  it("keeps every colour when the distance is 0", () => {
    expect(groupClusters(clusters, 0).groups).toHaveLength(3);
  });
});

describe("sketchRegions", () => {
  it("merges shades of one area into one shape", () => {
    // Stripes of two greens with a beige block: two shapes.
    const map = labelsFrom(
      Array.from({ length: 20 }, (_, y) =>
        Array.from({ length: 20 }, (_, x) => (x >= 12 && y >= 12 ? "2" : (x >> 2) % 2 ? "1" : "0")).join(""),
      ),
    );
    const s = sketchRegions(map, clusters, { minAreaPercent: 1 });
    expect(s.regions).toHaveLength(2);
  });
});
