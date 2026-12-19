// Image processing pipeline: pure functions, no React. Runs inside
// src/workers/pipeline.worker.ts. Images are processed at max 600 px on the
// long edge.
//
//   loadImage -> smoothForBlocks -> quantize -> cleanRegions -> valueBands -> traceOutlines
//   loadImage -> contourDrawing (sketch lines), smoothForBlocks -> valueMap (value study)

export * from "./types";
export { MAX_EDGE, fitToMaxEdge, FULL_CROP, MIN_CROP, clampCrop, cropRect, isFullCrop, type Crop } from "./size";
export { createRng } from "./rng";
export { rgbToOklab, oklabToRgb, oklabDist2 } from "./colour";
export { loadImage, type LoadDeps } from "./load";
export { kuwahara, smoothForBlocks, BLOCK_BLUR } from "./kuwahara";
export { gaussianBlur, blurImage } from "./blur";
export { shrink, enlarge } from "./resize";
export {
  contourDrawing,
  contrastScale,
  sketchDrawing,
  renderDrawing,
  SHAPES_DRAWING_OPTIONS,
  SHAPES_EDGE,
  SKETCH_DETAILS,
  type SketchDetail,
  edgeFlow,
  DEFAULT_DRAWING_OPTIONS,
  type DrawingOptions,
} from "./drawing";
export {
  quantize,
  MAX_SAMPLE,
  DEFAULT_QUANTIZE_OPTIONS,
  type QuantizeOptions,
  type QuantizeResult,
} from "./quantize";
export {
  cleanRegions,
  majorityFilter,
  connectedComponents,
  DEFAULT_CLEAN_OPTIONS,
  type CleanOptions,
  type CleanResult,
} from "./regions";
export {
  valueBands,
  DEFAULT_VALUE_OPTIONS,
  type ValueBand,
  type ValueOptions,
  type ClusterValue,
  valueMap,
  lightnessRange,
  valueStep,
  valueMinArea,
  DEFAULT_VALUE_MAP_OPTIONS,
  type LightnessRange,
  VALUE_MAP_DARK,
  type ValueMapOptions,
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
export {
  sketchRegions,
  groupClusters,
  DEFAULT_SKETCH_OPTIONS,
  type SketchOptions,
} from "./sketch";
export { traceBorders, smoothOpen, type Borders } from "./borders";
export { meanShift, DEFAULT_MEANSHIFT_OPTIONS, type MeanShiftOptions } from "./meanshift";
export { slic, DEFAULT_SLIC_OPTIONS, type SlicOptions, type SlicResult } from "./slic";
export { clusterMeans } from "./swatch";
