// Image processing pipeline: pure functions, no React, no DOM.
// Runs inside src/workers/pipeline.worker.ts.
// Images are processed at max 600 px on the long edge.

export const MAX_EDGE = 600;

/** Size to process an image at, keeping aspect ratio, long edge <= MAX_EDGE. */
export function fitToMaxEdge(
  width: number,
  height: number,
  maxEdge: number = MAX_EDGE,
): { width: number; height: number } {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.round(width * scale),
    height: Math.round(height * scale),
  };
}
