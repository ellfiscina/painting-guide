import { describe, expect, it } from "vitest";
import { MIN_CROP, clampCrop, cropRect, fitToMaxEdge, isFullCrop } from "./size";

describe("fitToMaxEdge", () => {
  it("scales the long edge down to 600 px", () => {
    expect(fitToMaxEdge(1200, 800)).toEqual({ width: 600, height: 400 });
    expect(fitToMaxEdge(800, 1600)).toEqual({ width: 300, height: 600 });
  });

  it("leaves small images unchanged", () => {
    expect(fitToMaxEdge(400, 300)).toEqual({ width: 400, height: 300 });
  });
});

describe("crop", () => {
  it("turns fractions into whole pixels", () => {
    expect(cropRect(1000, 500, { x: 0.1, y: 0.2, w: 0.5, h: 0.5 })).toEqual({ x: 100, y: 100, width: 500, height: 250 });
  });

  it("keeps the crop inside the photo and at least MIN_CROP", () => {
    expect(clampCrop({ x: 0.95, y: -0.2, w: 0.01, h: 2 })).toEqual({ x: 0.9, y: 0, w: MIN_CROP, h: 1 });
  });

  it("uses the whole photo without a crop", () => {
    expect(cropRect(640, 480)).toEqual({ x: 0, y: 0, width: 640, height: 480 });
    expect(isFullCrop(undefined)).toBe(true);
    expect(isFullCrop({ x: 0, y: 0, w: 1, h: 0.9 })).toBe(false);
  });
});
