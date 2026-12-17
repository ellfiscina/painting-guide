import { MAX_EDGE, cropRect, fitToMaxEdge, type Crop } from "./size";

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
 * Decodes a photo, applies its EXIF orientation, keeps only the crop (given
 * as fractions of the oriented photo) and downscales it so the long edge is
 * at most maxEdge px. Large reductions are done in halving steps,
 * which keeps detail where one big drawImage would alias (Safari in particular).
 */
export async function loadImage(
  file: Blob,
  maxEdge: number = MAX_EDGE,
  deps: LoadDeps = browserDeps(),
  crop?: Crop,
): Promise<ImageData> {
  const bitmap = await deps.createImageBitmap(file, {
    imageOrientation: "from-image",
  });
  try {
    // The crop is cut out by the first draw, so the full-size photo is
    // never copied (a 12 MP photo is 48 MB as pixels).
    const rect = cropRect(bitmap.width, bitmap.height, crop);
    const target = fitToMaxEdge(rect.width, rect.height, maxEdge);
    let source: CanvasImageSource = bitmap;
    let src = rect;
    while (src.width / 2 >= target.width * 1.01 && src.height / 2 >= target.height * 1.01) {
      const hw = Math.round(src.width / 2);
      const hh = Math.round(src.height / 2);
      const step = deps.createCanvas(hw, hh);
      drawSmooth(step, source, src, hw, hh);
      source = step;
      src = { x: 0, y: 0, width: hw, height: hh };
    }
    const out = deps.createCanvas(target.width, target.height);
    const ctx = drawSmooth(out, source, src, target.width, target.height);
    return ctx.getImageData(0, 0, target.width, target.height);
  } finally {
    bitmap.close();
  }
}

function drawSmooth(
  canvas: OffscreenCanvas,
  source: CanvasImageSource,
  src: { x: number; y: number; width: number; height: number },
  width: number,
  height: number,
): OffscreenCanvasRenderingContext2D {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("2D canvas is not available");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, src.x, src.y, src.width, src.height, 0, 0, width, height);
  return ctx;
}
