import { describe, expect, it } from "vitest";
import { LOUPE_GAP, loupePlace } from "./loupe-place";

const W = 360;
const H = 400;
const SIZE = 132;

describe("loupePlace", () => {
  it("sits above the finger", () => {
    expect(loupePlace({ x: 180, y: 300 }, W, H, SIZE)).toEqual({ x: 180, y: 300 - LOUPE_GAP - SIZE / 2 });
  });

  it("stays inside the box and never under the finger", () => {
    for (let x = 0; x <= W; x += 10)
      for (let y = 0; y <= H; y += 10) {
        const c = loupePlace({ x, y }, W, H, SIZE);
        expect(c.x).toBeGreaterThanOrEqual(SIZE / 2);
        expect(c.x).toBeLessThanOrEqual(W - SIZE / 2);
        expect(c.y).toBeGreaterThanOrEqual(SIZE / 2);
        expect(c.y).toBeLessThanOrEqual(H - SIZE / 2);
        expect(Math.hypot(c.x - x, c.y - y)).toBeGreaterThanOrEqual(SIZE / 2 + LOUPE_GAP - 1);
      }
  });
});
