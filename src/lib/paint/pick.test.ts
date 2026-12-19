import { describe, expect, it } from "vitest";
import { swatchAt } from "./pick";

// 2 x 1 image: a red pixel, then a green one.
const blocks = new Uint8ClampedArray([255, 0, 0, 255, 0, 128, 0, 255]);
const palette = [
  { id: "red", hex: "#FF0000" },
  { id: "green", hex: "#008000" },
];

describe("swatchAt", () => {
  it("finds the swatch painted at a point", () => {
    expect(swatchAt(blocks, 2, 1, 0.1, 0.5, palette)).toBe("red");
    expect(swatchAt(blocks, 2, 1, 0.9, 0.5, palette)).toBe("green");
    expect(swatchAt(blocks, 2, 1, 1, 1, palette)).toBe("green");
  });

  it("takes the nearest swatch when the colour is a little off", () => {
    const off = new Uint8ClampedArray([250, 6, 3, 255]);
    expect(swatchAt(off, 1, 1, 0.5, 0.5, palette)).toBe("red");
  });

  it("returns null outside the image or without a palette", () => {
    expect(swatchAt(blocks, 2, 1, -0.1, 0.5, palette)).toBeNull();
    expect(swatchAt(blocks, 2, 1, 0.5, 1.2, palette)).toBeNull();
    expect(swatchAt(blocks, 2, 1, 0.5, 0.5, [])).toBeNull();
    expect(swatchAt(blocks, 2, 1, NaN, 0.5, palette)).toBeNull();
  });
});
