import { describe, expect, it, vi } from "vitest";
import { loadImage, type LoadDeps } from "./load";

function fakeDeps(width: number, height: number) {
  const bitmap = { width, height, close: vi.fn() } as unknown as ImageBitmap;
  const canvases: { width: number; height: number; draws: number[][] }[] = [];
  const deps: LoadDeps = {
    createImageBitmap: vi.fn(async () => bitmap),
    createCanvas: (w, h) => {
      const record = { width: w, height: h, draws: [] as number[][] };
      canvases.push(record);
      const ctx = {
        imageSmoothingEnabled: false,
        imageSmoothingQuality: "low",
        drawImage: (_src: unknown, ...args: number[]) => record.draws.push(args),
        getImageData: (_x: number, _y: number, gw: number, gh: number) => ({
          width: gw,
          height: gh,
          data: new Uint8ClampedArray(gw * gh * 4),
        }),
      };
      return { width: w, height: h, getContext: () => ctx } as unknown as OffscreenCanvas;
    },
  };
  return { deps, bitmap, canvases };
}

describe("loadImage", () => {
  it("respects EXIF orientation", async () => {
    const { deps } = fakeDeps(800, 600);
    await loadImage(new Blob(), 600, deps);
    expect(deps.createImageBitmap).toHaveBeenCalledWith(expect.anything(), {
      imageOrientation: "from-image",
    });
  });

  it("downscales to 600 px on the long edge", async () => {
    const { deps } = fakeDeps(4000, 3000);
    const img = await loadImage(new Blob(), 600, deps);
    expect([img.width, img.height]).toEqual([600, 450]);
  });

  it("halves large photos in steps before the final resize", async () => {
    const { deps, canvases } = fakeDeps(4000, 3000);
    await loadImage(new Blob(), 600, deps);
    expect(canvases.map((c) => c.width)).toEqual([2000, 1000, 600]);
  });

  it("cuts out the crop in the first draw and fits the crop to 600 px", async () => {
    const { deps, canvases } = fakeDeps(4000, 3000);
    const img = await loadImage(new Blob(), 600, deps, { x: 0.5, y: 0, w: 0.5, h: 1 });
    expect([img.width, img.height]).toEqual([400, 600]);
    expect(canvases[0].draws[0].slice(0, 4)).toEqual([2000, 0, 2000, 3000]);
    // Later draws read the whole of the previous step.
    expect(canvases[1].draws[0].slice(0, 4)).toEqual([0, 0, canvases[0].width, canvases[0].height]);
  });

  it("keeps small photos at their size and closes the bitmap", async () => {
    const { deps, bitmap } = fakeDeps(300, 500);
    const img = await loadImage(new Blob(), 600, deps);
    expect([img.width, img.height]).toEqual([300, 500]);
    expect(bitmap.close).toHaveBeenCalled();
  });
});
