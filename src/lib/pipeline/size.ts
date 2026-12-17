// Images are processed at max 600 px on the long edge.
export const MAX_EDGE = 600;

/** Size to process an image at, keeping aspect ratio, long edge <= maxEdge. */
export function fitToMaxEdge(
  width: number,
  height: number,
  maxEdge: number = MAX_EDGE,
): { width: number; height: number } {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Part of a photo to keep, as fractions (0-1) of its width and height. */
export type Crop = { x: number; y: number; w: number; h: number };

export const FULL_CROP: Crop = { x: 0, y: 0, w: 1, h: 1 };

/** Smallest crop side, as a fraction of the photo. */
export const MIN_CROP = 0.1;

/** Clamps a crop into the photo, at least MIN_CROP on each side. */
export function clampCrop(crop: Crop): Crop {
  const w = Math.min(1, Math.max(MIN_CROP, crop.w));
  const h = Math.min(1, Math.max(MIN_CROP, crop.h));
  return {
    x: Math.min(1 - w, Math.max(0, crop.x)),
    y: Math.min(1 - h, Math.max(0, crop.y)),
    w,
    h,
  };
}

export function isFullCrop(crop: Crop | undefined): boolean {
  return !crop || (crop.x <= 0 && crop.y <= 0 && crop.w >= 1 && crop.h >= 1);
}

/** The crop in whole pixels of a width x height photo, at least 1 px. */
export function cropRect(
  width: number,
  height: number,
  crop: Crop = FULL_CROP,
): { x: number; y: number; width: number; height: number } {
  const c = clampCrop(crop);
  const x = Math.min(width - 1, Math.round(c.x * width));
  const y = Math.min(height - 1, Math.round(c.y * height));
  return {
    x,
    y,
    width: Math.max(1, Math.min(width - x, Math.round(c.w * width))),
    height: Math.max(1, Math.min(height - y, Math.round(c.h * height))),
  };
}
