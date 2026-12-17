import { MAX_EDGE, fitToMaxEdge } from "./size";

/** The bits of the browser loadImage needs, injectable for tests. */
export type LoadDeps = {
  createImageBitmap: (
    image: Blob,
    options: ImageBitmapOptions,
  ) => Promise<ImageBitmap>;
  createCanvas: (width: number, height: number) => OffscreenCanvas;
};

const browserDeps = (): LoadDeps => ({
  createImageBitmap: (image, options) => createImageBitmap(image, options),
  createCanvas: (width, height) => new OffscreenCanvas(width, height),
});

/**
 * Decodes a photo, applies its EXIF orientation and downscales it so the long
 * edge is at most maxEdge px. Large reductions are done in halving steps,
 * which keeps detail where one big drawImage would alias (Safari in particular).
 */
export async function loadImage(
  file: Blob,
  maxEdge: number = MAX_EDGE,
  deps: LoadDeps = browserDeps(),
): Promise<ImageData> {
  const bitmap = await deps.createImageBitmap(file, {
    imageOrientation: "from-image",
  });
  try {
    const target = fitToMaxEdge(bitmap.width, bitmap.height, maxEdge);
    let source: CanvasImageSource = bitmap;
    let w = bitmap.width;
    let h = bitmap.height;
    while (w / 2 >= target.width * 1.01 && h / 2 >= target.height * 1.01) {
      const hw = Math.round(w / 2);
      const hh = Math.round(h / 2);
      const step = deps.createCanvas(hw, hh);
      drawSmooth(step, source, hw, hh);
      source = step;
      w = hw;
      h = hh;
    }
    const out = deps.createCanvas(target.width, target.height);
    const ctx = drawSmooth(out, source, target.width, target.height);
    return ctx.getImageData(0, 0, target.width, target.height);
  } finally {
    bitmap.close();
  }
}

function drawSmooth(
  canvas: OffscreenCanvas,
  source: CanvasImageSource,
  width: number,
  height: number,
): OffscreenCanvasRenderingContext2D {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("2D canvas is not available");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, width, height);
  return ctx;
}
