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
