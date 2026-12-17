import { describe, expect, it } from "vitest";
import { clusterMeans } from "./swatch";
import { makeImage } from "./testUtils";
import type { Cluster } from "./types";

describe("clusterMeans", () => {
  it("takes each cluster's colour from the image's pixels", () => {
    const img = makeImage(4, 1, (x) => (x < 2 ? [200, 0, 0] : [0, 0, 200]));
    const labels = new Uint8Array([0, 0, 1, 1]);
    const grey: Cluster = { index: 0, oklab: { l: 0.5, a: 0, b: 0 }, rgb: [128, 128, 128], hex: "#808080", count: 2 };
    const out = clusterMeans([grey, { ...grey, index: 1 }, { ...grey, index: 2, count: 0 }], labels, img);
    expect(out[0].rgb).toEqual([200, 0, 0]);
    expect(out[1].rgb).toEqual([0, 0, 200]);
    expect(out[2].hex).toBe("#808080");
  });
});
