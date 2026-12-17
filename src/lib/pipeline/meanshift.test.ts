import { describe, expect, it } from "vitest";
import { meanShift } from "./meanshift";
import { createRng } from "./rng";
import { makeImage } from "./testUtils";

describe("meanShift", () => {
  it("finds the number of colours by itself", () => {
    const img = makeImage(30, 10, (x) => (x < 10 ? [200, 40, 40] : x < 20 ? [40, 160, 60] : [240, 240, 220]));
    const q = meanShift(img, { bandwidth: 0.05, minShare: 0 });
    expect(q.clusters.map((c) => c.hex).sort()).toEqual(["#28a03c", "#c82828", "#f0f0dc"].sort());
  });

  it("gives a small bright patch its own colour", () => {
    const rng = createRng(4);
    const img = makeImage(200, 100, (x, y) =>
      (x - 100) ** 2 + (y - 50) ** 2 < 25 ? [250, 210, 90] : [20 + rng() * 40, 22 + rng() * 35, 18 + rng() * 30],
    );
    const q = meanShift(img, { bandwidth: 0.05 });
    const sun = q.clusters[q.labels[50 * 200 + 100]];
    expect(sun.oklab.l).toBeGreaterThan(0.8);
    expect(sun.count).toBeLessThan(200);
  });

  it("respects maxColours, keeping the largest", () => {
    const img = makeImage(40, 10, (x) => (x < 25 ? [200, 40, 40] : x < 35 ? [40, 160, 60] : [240, 240, 220]));
    const q = meanShift(img, { bandwidth: 0.05, minShare: 0, maxColours: 2 });
    expect(q.clusters).toHaveLength(2);
    expect(q.clusters.map((c) => c.hex)).not.toContain("#f0f0dc");
  });

  it("is deterministic and labels every pixel", () => {
    const rng = createRng(5);
    const img = makeImage(120, 80, () => [rng() * 255, rng() * 255, rng() * 255]);
    const a = meanShift(img);
    const b = meanShift(img);
    expect(a.labels).toEqual(b.labels);
    expect(a.clusters.reduce((s, c) => s + c.count, 0)).toBe(120 * 80);
  });

  it("still separates colours at a tiny bandwidth (coarser grid)", () => {
    const img = makeImage(30, 10, (x) => (x < 10 ? [200, 40, 40] : x < 20 ? [40, 160, 60] : [240, 240, 220]));
    const q = meanShift(img, { bandwidth: 0.005, minShare: 0 });
    expect(q.clusters).toHaveLength(3);
  });
});
