import { describe, expect, it } from "vitest";
import { kuwahara, smoothForBlocks } from "./kuwahara";
import { createRng } from "./rng";
import { makeImage, pixel } from "./testUtils";

describe("kuwahara", () => {
  it("keeps the image size", () => {
    const out = kuwahara(makeImage(13, 7, () => [10, 20, 30]), 3);
    expect([out.width, out.height, out.data.length]).toEqual([13, 7, 13 * 7 * 4]);
  });

  it("leaves a flat image unchanged", () => {
    const out = kuwahara(makeImage(10, 10, () => [100, 150, 200]), 4);
    for (let y = 0; y < 10; y++)
      for (let x = 0; x < 10; x++) expect(pixel(out, x, y)).toEqual([100, 150, 200]);
  });

  it("keeps a hard edge sharp", () => {
    const img = makeImage(20, 10, (x) => (x < 10 ? [20, 20, 20] : [230, 230, 230]));
    const out = kuwahara(img, 4);
    for (let y = 0; y < 10; y++) {
      expect(pixel(out, 9, y)).toEqual([20, 20, 20]);
      expect(pixel(out, 10, y)).toEqual([230, 230, 230]);
    }
  });

  it("reduces noise in flat areas", () => {
    const rng = createRng(3);
    const img = makeImage(40, 40, () => {
      const v = 128 + Math.round((rng() - 0.5) * 60);
      return [v, v, v];
    });
    const variance = (data: Uint8ClampedArray) => {
      let s = 0, s2 = 0;
      const n = data.length / 4;
      for (let i = 0; i < data.length; i += 4) {
        s += data[i];
        s2 += data[i] * data[i];
      }
      return s2 / n - (s / n) ** 2;
    };
    expect(variance(kuwahara(img, 3).data)).toBeLessThan(variance(img.data) / 4);
  });

  it("is deterministic", () => {
    const rng = createRng(9);
    const img = makeImage(30, 20, () => [rng() * 255, rng() * 255, rng() * 255]);
    expect(kuwahara(img, 5).data).toEqual(kuwahara(img, 5).data);
  });
});

describe("smoothForBlocks", () => {
  it("rounds the Kuwahara output with a blur", () => {
    const img = makeImage(30, 30, (x, y) => ((x + y) % 7 < 3 ? [200, 60, 60] : [60, 200, 60]));
    const k = kuwahara(img, 3);
    expect(smoothForBlocks(img, 3, 0).data).toEqual(k.data);
    expect(smoothForBlocks(img, 3).data).not.toEqual(k.data);
  });
});
