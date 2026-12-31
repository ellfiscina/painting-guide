import { describe, expect, it } from "vitest";
import { pixelAt, sampleColour, sampleRadius } from "./sample";

type Rgb = [number, number, number];

function image(w: number, h: number, at: (x: number, y: number) => Rgb): Uint8ClampedArray {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set([...at(x, y), 255], (y * w + x) * 4);
  return d;
}

describe("sampleColour", () => {
  it("gives a flat area's exact colour", () => {
    expect(sampleColour(image(20, 20, () => [124, 74, 134]), 20, 20, 0.5, 0.5, 3)).toBe("#7C4A86");
  });

  it("ignores a stray pixel under the finger", () => {
    const d = image(21, 21, (x, y) => (x === 10 && y === 10 ? [255, 255, 255] : [40, 90, 60]));
    expect(sampleColour(d, 21, 21, 0.5, 0.5, 3)).toBe("#285A3C");
  });

  it("keeps to one side of an edge instead of mixing both", () => {
    const d = image(20, 20, (x) => (x < 10 ? [200, 30, 30] : [30, 60, 200]));
    expect(sampleColour(d, 20, 20, 9 / 20, 0.5, 3)).toBe("#C81E1E");
    expect(sampleColour(d, 20, 20, 10 / 20, 0.5, 3)).toBe("#1E3CC8");
  });

  it("gives a colour that is in the photo where three meet", () => {
    const three: Rgb[] = [[220, 40, 40], [40, 200, 60], [50, 60, 220]];
    const d = image(21, 21, (x, y) => three[y < 10 ? 0 : x < 10 ? 1 : 2]);
    expect(["#DC2828", "#28C83C", "#323CDC"]).toContain(sampleColour(d, 21, 21, 0.5, 0.5, 3));
  });

  it("works in corners and for points past the edge", () => {
    const d = image(10, 10, (x) => (x < 5 ? [0, 0, 0] : [255, 255, 255]));
    expect(sampleColour(d, 10, 10, 0, 0, 3)).toBe("#000000");
    expect(sampleColour(d, 10, 10, 1.4, 1, 3)).toBe("#FFFFFF");
  });
});

describe("sample spot", () => {
  it("scales with the image", () => {
    expect(sampleRadius(600, 400)).toBe(3);
    expect(sampleRadius(400, 600)).toBe(3);
    expect(sampleRadius(80, 60)).toBe(1);
  });

  it("maps fractions to pixels, kept inside the image", () => {
    expect(pixelAt(600, 400, 0.5, 0.5)).toEqual({ px: 300, py: 200 });
    expect(pixelAt(600, 400, 1, -0.2)).toEqual({ px: 599, py: 0 });
  });
});
