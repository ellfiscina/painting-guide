import { describe, expect, it } from "vitest";
import { recount, renderClusters, renderValues, VALUE_GREYS } from "./render";
import type { Cluster } from "./types";
import type { ClusterValue } from "./values";

const clusters: Cluster[] = [
  { index: 0, oklab: { l: 0.2, a: 0, b: 0 }, rgb: [10, 20, 30], hex: "#0a141e", count: 0 },
  { index: 1, oklab: { l: 0.9, a: 0, b: 0 }, rgb: [200, 210, 220], hex: "#c8d2dc", count: 0 },
];

describe("render", () => {
  it("paints cluster colours", () => {
    const img = renderClusters(new Uint8Array([0, 1]), 2, 1, clusters);
    expect([...img.data]).toEqual([10, 20, 30, 255, 200, 210, 220, 255]);
  });

  it("paints value greys with highlights in white", () => {
    const values: ClusterValue[] = [
      { cluster: 0, lightness: 0.2, band: "dark", coverage: 0.5, highlight: false },
      { cluster: 1, lightness: 0.9, band: "light", coverage: 0.5, highlight: true },
    ];
    const img = renderValues(new Uint8Array([0, 1]), 2, 1, values);
    expect(img.data[0]).toBe(VALUE_GREYS.dark);
    expect(img.data[4]).toBe(255);
  });

  it("recounts clusters from labels", () => {
    expect(recount(clusters, new Uint8Array([1, 1, 0])).map((c) => c.count)).toEqual([1, 2]);
  });
});
