// Image processing pipeline: pure functions, no React. Runs inside
// src/workers/pipeline.worker.ts. Images are processed at max 600 px on the
// long edge.
//
//   loadImage -> kuwahara -> quantize -> cleanRegions -> valueBands -> traceOutlines

export * from "./types";
export { MAX_EDGE, fitToMaxEdge } from "./size";
export { createRng } from "./rng";
export { rgbToOklab, oklabToRgb, oklabDist2 } from "./colour";
export { loadImage, type LoadDeps } from "./load";
export { kuwahara } from "./kuwahara";
export { quantize, MAX_SAMPLE, type QuantizeResult } from "./quantize";
export { cleanRegions, majorityFilter, connectedComponents, type CleanResult } from "./regions";
export {
  valueBands,
  DEFAULT_VALUE_OPTIONS,
  type ValueBand,
  type ValueOptions,
  type ClusterValue,
} from "./values";
export {
  traceOutlines,
  marchingSquares,
  simplifyRing,
  chaikin,
  ringsToPath,
  DEFAULT_OUTLINE_OPTIONS,
  type Outline,
  type OutlineOptions,
  type Point,
} from "./outlines";
export { renderClusters, renderValues, recount, VALUE_GREYS } from "./render";
