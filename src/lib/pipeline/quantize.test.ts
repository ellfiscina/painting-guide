import { describe, expect, it } from "vitest";
import { quantize } from "./quantize";
import { createRng } from "./rng";
import { makeImage } from "./testUtils";

const stripes = makeImage(30, 10, (x) =>
  x < 10 ? [200, 40, 40] : x < 20 ? [40, 160, 60] : [240, 240, 220],
);

describe("quantize", () => {
  it("recovers distinct colours exactly", () => {
    const q = quantize(stripes, 3, 1);
    expect(q.clusters.map((c) => c.hex).sort()).toEqual(["#28a03c", "#c82828", "#f0f0dc"].sort());
    expect(q.clusters.map((c) => c.count)).toEqual([100, 100, 100]);
  });

  it("labels every pixel with its cluster", () => {
    const q = quantize(stripes, 3, 1);
    const hexAt = (x: number) => q.clusters[q.labels[x]].hex;
    expect([hexAt(0), hexAt(15), hexAt(25)]).toEqual(["#c82828", "#28a03c", "#f0f0dc"]);
  });

  it("sorts clusters dark to light", () => {
    const q = quantize(stripes, 3, 1);
    const ls = q.clusters.map((c) => c.oklab.l);
    expect([...ls].sort((a, b) => a - b)).toEqual(ls);
    q.clusters.forEach((c, i) => expect(c.index).toBe(i));
  });

  it("returns fewer clusters when the image has fewer colours than k", () => {
    expect(quantize(stripes, 8, 1).clusters).toHaveLength(3);
  });

  it("is deterministic for the same seed", () => {
    const rng = createRng(5);
    const img = makeImage(200, 150, () => [rng() * 255, rng() * 255, rng() * 255]);
    const a = quantize(img, 8, 42);
    const b = quantize(img, 8, 42);
    expect(a.labels).toEqual(b.labels);
    expect(a.clusters).toEqual(b.clusters);
  });

  it("assigns all pixels of images larger than the sample", () => {
    // 250 x 100 = 25,000 pixels, more than the 20,000 sample.
    const img = makeImage(250, 100, (x, y) => (x + y < 150 ? [10, 10, 80] : [250, 200, 0]));
    const q = quantize(img, 2, 7);
    expect(q.labels).toHaveLength(25_000);
    expect(q.clusters[0].count + q.clusters[1].count).toBe(25_000);
    expect(q.labels[0]).not.toBe(q.labels[249 + 99 * 250]);
  });

  it("drops near-duplicate colours instead of splitting one area many ways", () => {
    // Noisy dark area only: plain k-means returns 8 barely different darks.
    const rng = createRng(3);
    const img = makeImage(120, 80, () => {
      const v = 20 + rng() * 25;
      return [v, v + 2, v];
    });
    const plain = quantize(img, 8, 1, { minSeparation: 0 });
    const spread = quantize(img, 8, 1);
    expect(plain.clusters).toHaveLength(8);
    expect(spread.clusters.length).toBeLessThan(4);
  });

  it("gives a colour to a small saturated patch inside a large varied area", () => {
    // 98% noisy dark browns, a 2% rust-orange patch (autumn leaves).
    const rng = createRng(9);
    const img = makeImage(200, 100, (x, y) =>
      x < 20 && y < 20 ? [150, 70, 35] : [30 + rng() * 60, 28 + rng() * 50, 22 + rng() * 40],
    );
    const q = quantize(img, 6, 1);
    const patch = q.clusters[q.labels[10 * 200 + 10]];
    // The patch's colour is its own, not a brown shared with the background.
    expect(patch.count).toBeLessThan(800);
    expect(patch.oklab.a).toBeGreaterThan(0.06);
  });
});
