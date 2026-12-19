import { describe, expect, it } from "vitest";
import { contourDrawing, contrastScale, edgeFlow, renderDrawing, sketchDrawing } from "./drawing";
import { gaussianBlur, blurImage } from "./blur";
import { makeImage, pixel } from "./testUtils";

describe("gaussianBlur", () => {
  it("keeps a flat image flat and preserves the mean", () => {
    const src = new Float32Array(20 * 10).fill(0.5);
    src[105] = 1.5;
    const out = gaussianBlur(src, 20, 10, 1.5);
    const sum = (a: Float32Array) => a.reduce((s, v) => s + v, 0);
    expect(sum(out)).toBeCloseTo(sum(src), 2);
    expect(out[105]).toBeLessThan(1.5);
    expect(out[0]).toBeCloseTo(0.5, 5);
  });

  it("blurImage sets alpha and keeps colour", () => {
    const img = makeImage(8, 8, () => [200, 100, 50]);
    const out = blurImage(img, 1);
    expect(pixel(out, 4, 4)).toEqual([200, 100, 50]);
    expect(out.data[3]).toBe(255);
  });
});

describe("edgeFlow", () => {
  it("runs along a vertical edge", () => {
    const w = 20, h = 20;
    const L = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) L[y * w + x] = x < 10 ? 0.2 : 0.8;
    const { tx, ty } = edgeFlow([L], [1], w, h, 1);
    const i = 10 * w + 10;
    expect(Math.abs(ty[i])).toBeGreaterThan(0.99);
    expect(Math.abs(tx[i])).toBeLessThan(0.1);
  });
});

describe("contourDrawing", () => {
  it("leaves a flat image blank", () => {
    const ink = contourDrawing(makeImage(40, 30, () => [120, 160, 90]));
    expect(ink.every((v) => v === 0)).toBe(true);
  });

  it("draws one line on the dark side of an edge", () => {
    const w = 60, h = 40;
    const img = makeImage(w, h, (x) => (x < 30 ? [40, 40, 40] : [230, 230, 230]));
    const ink = contourDrawing(img);
    const row = 20;
    const inked = [...Array(w).keys()].filter((x) => ink[row * w + x] > 0);
    expect(inked.length).toBeGreaterThan(0);
    // All on the dark side, right next to the edge.
    expect(Math.min(...inked)).toBeGreaterThanOrEqual(25);
    expect(Math.max(...inked)).toBeLessThan(30);
    // Far from the edge stays paper.
    expect(ink[row * w + 5]).toBe(0);
    expect(ink[row * w + 50]).toBe(0);
  });

  it("finds a hue edge at equal lightness", () => {
    const w = 60, h = 40;
    // Similar lightness, different hue (orange against teal).
    const img = makeImage(w, h, (x) => (x < 30 ? [214, 120, 40] : [40, 160, 150]));
    // A plain step in hue is a weak line, so keep faint lines for the test.
    const ink = contourDrawing(img, { strongFrom: 0 });
    expect(ink.some((v) => v > 0)).toBe(true);
    expect(contourDrawing(img, { strongFrom: 0, chromaWeight: 0 }).reduce((s, v) => s + v, 0))
      .toBeLessThan(ink.reduce((s, v) => s + v, 0));
  });

  it("drops isolated specks of texture", () => {
    const w = 60, h = 60;
    const img = makeImage(w, h, (x, y) => (x === 30 && y === 30 ? [150, 150, 150] : [160, 160, 160]));
    expect(contourDrawing(img).every((v) => v === 0)).toBe(true);
  });

  it("is deterministic", () => {
    const img = makeImage(50, 40, (x, y) => [(x * 37 + y * 11) % 256, (x * y) % 256, (y * 53) % 256]);
    expect(contourDrawing(img)).toEqual(contourDrawing(img));
  });

  it("still draws a soft, low-contrast photo", () => {
    const w = 60, h = 40;
    // A faint edge, 30 grey levels apart: too weak for the fixed threshold.
    const img = makeImage(w, h, (x) => (x < 30 ? [120, 120, 120] : [150, 150, 150]));
    expect(contourDrawing(img, { minScale: 1 }).every((v) => v === 0)).toBe(true);
    expect(contourDrawing(img).some((v) => v > 0)).toBe(true);
  });

  it("draws less for big shapes than for detail", () => {
    // One big edge, plus short dark dashes (texture) on the light side.
    const img = makeImage(80, 60, (x, y) => {
      const dash = x > 48 && x % 10 < 2 && y % 20 < 10;
      const g = x < 40 ? 60 : dash ? 110 : 200;
      return [g, g, g];
    });
    const sum = (a: Uint8Array) => a.reduce((s, v) => s + (v > 0 ? 1 : 0), 0);
    const shapes = sum(sketchDrawing(img, "shapes"));
    expect(shapes).toBeGreaterThan(0);
    expect(shapes).toBeLessThan(sum(sketchDrawing(img, "detailed")));
  });

  it("outlines a textured shape against the sky, not its texture", () => {
    // A 300 x 300 "tree" of orange and brown leaf speckle on a blue sky, in a
    // 600 x 450 photo, about as light as the sky overall: the tree is told
    // apart by its colour. Its outline should be drawn; the leaves should not.
    // Leaves are 2 x 2 px clumps, each light or dark at random (seeded hash).
    const leaf = (x: number, y: number) => {
      const h = Math.imul(Math.floor(x / 2) * 73856093 ^ Math.floor(y / 2) * 19349663, 2654435761) >>> 0;
      return (h >>> 16) % 2 === 0;
    };
    const inTree = (x: number, y: number) => x >= 100 && x < 400 && y >= 100 && y < 400;
    const img = makeImage(600, 450, (x, y) => {
      if (!inTree(x, y)) return [70, 110, 200];
      return leaf(x, y) ? [225, 140, 40] : [120, 75, 25];
    });
    const ink = sketchDrawing(img, "shapes");
    const inked = (x0: number, y0: number, x1: number, y1: number) => {
      let n = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (ink[y * 600 + x] > 0) n++;
      return n;
    };
    // Each side of the tree gets a line near it...
    expect(inked(90, 150, 111, 350)).toBeGreaterThan(100); // left
    expect(inked(389, 150, 411, 350)).toBeGreaterThan(100); // right
    expect(inked(150, 90, 350, 111)).toBeGreaterThan(100); // top
    // ...and the inside, all leaves, stays nearly blank.
    expect(inked(150, 150, 350, 350)).toBeLessThan(0.01 * 200 * 200);
  });

  it("contrastScale only lowers the threshold for weak edges", () => {
    expect(contrastScale(new Float32Array([0, 0.08, 0.1]), 0.04, 0.2)).toBe(1);
    expect(contrastScale(new Float32Array([0, 0.01, 0.01]), 0.04, 0.2)).toBeCloseTo(0.25, 5);
    expect(contrastScale(new Float32Array([0.0001]), 0.04, 0.2)).toBe(0.2);
    expect(contrastScale(new Float32Array([0, -1]), 0.04, 0.2)).toBe(1);
  });

  it("renders ink on white paper", () => {
    const out = renderDrawing(new Uint8Array([0, 255]), 2, 1, [10, 20, 30]);
    expect([...out.data]).toEqual([255, 255, 255, 255, 10, 20, 30, 255]);
  });
});
