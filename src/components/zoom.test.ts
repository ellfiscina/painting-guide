import { describe, expect, it } from "vitest";
import { IDENTITY, clampView, pan, pinch, zoomAt } from "./zoom";

describe("zoom", () => {
  it("never zooms out past the whole picture or shows past its edges", () => {
    expect(clampView({ scale: 0.5, x: 40, y: -10 }, 100, 80)).toEqual(IDENTITY);
    expect(clampView({ scale: 2, x: -500, y: 10 }, 100, 80)).toEqual({ scale: 2, x: -100, y: 0 });
  });

  it("keeps the point under the fingers still while zooming", () => {
    const v = zoomAt(IDENTITY, 2, { x: 30, y: 20 }, 100, 80);
    expect(v.scale).toBe(2);
    // Content point (30, 20) stays at screen (30, 20).
    expect(30 * v.scale + v.x).toBeCloseTo(30);
    expect(20 * v.scale + v.y).toBeCloseTo(20);
  });

  it("pinches by the change in finger distance and follows the midpoint", () => {
    const v = pinch(IDENTITY, { x: 40, y: 40 }, { x: 60, y: 40 }, { x: 30, y: 40 }, { x: 70, y: 40 }, 100, 80);
    expect(v.scale).toBe(2);
    expect(50 * v.scale + v.x).toBeCloseTo(50);
  });

  it("pans only within the zoomed picture", () => {
    const v = pan({ scale: 2, x: -50, y: -40 }, 20, -100, 100, 80);
    expect(v).toEqual({ scale: 2, x: -30, y: -80 });
    expect(pan(IDENTITY, 30, 30, 100, 80)).toEqual(IDENTITY);
  });
});
