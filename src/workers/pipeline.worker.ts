/// <reference lib="webworker" />
// Runs the image pipeline off the main thread. Photos never leave the device.
// Each stage's output is cached against the settings it depends on, so moving
// one slider only re-runs that stage and the ones after it.

import { buildPalette, findRecipe, groupClusters, paintSetKey, watercolourSet, withSwatchColours, type Swatch } from "@/lib/paint";
import {
  clusterMeans,
  cleanRegions,
  lightnessRange,
  kuwahara,
  contourDrawing,
  renderDrawing,
  smoothForBlocks,
  valueMap,
  loadImage,
  meanShift,
  quantize,
  slic,
  recount,
  renderClusters,
  sketchRegions,
  traceBorders,
  marchingSquares,
  simplifyRing,
  chaikin,
  ringsToPath,
  DEFAULT_OUTLINE_OPTIONS,
  valueBands,
  type CleanResult,
  type Cluster,
  type ClusterValue,
  type Borders,
  type QuantizeResult,
  type LightnessRange,
  type RgbaImage,
} from "@/lib/pipeline";
import { DEFAULT_PIPELINE_SETTINGS, imageCacheKey } from "./pipeline.protocol";
import type {
  ClusterInfo,
  PipelineRequest,
  PipelineResponse,
  PipelineResult,
  RecipeRequest,
  RecipeResponse,
  StageTimings,
} from "./pipeline.protocol";
import { buildSteps, isOpaque, type LayerRegion, type Step } from "@/lib/steps";

type Cached<T> = { key: string; value: T } | null;

let photo: Cached<Blob> = null;
/** Saved 600 px pixels for the photo, keyed like `image`. */
let saved: Cached<RgbaImage> = null;
let image: Cached<RgbaImage> = null;
let smoothed: Cached<RgbaImage> = null;
let quantized: Cached<QuantizeResult> = null;
let cleaned: Cached<CleanResult> = null;
let values: Cached<ClusterValue[]> = null;
let sketch: Cached<{ borders: Borders; shapes: number }> = null;
let photoSmoothed: Cached<RgbaImage> = null;
let drawing: Cached<RgbaImage> = null;
let valueStudy: Cached<{ image: RgbaImage; range: LightnessRange }> = null;
let targets: Cached<Cluster[]> = null;
let palette: Cached<Swatch[]> = null;
let outlines: Cached<{ fill: string; d: string }[]> = null;
let steps: Cached<Step[]> = null;

// Swatch colours come from the photo, lightly smoothed, not from the
// heavily smoothed image the colours were clustered on.
const SWATCH_RADIUS = 1;
// The sketch has only big shapes, simplified more than the colour blocks.
const SKETCH_SIMPLIFY = 1.5;
// Step fills stay within this many px of the pixels, so neighbours meet.
const FILL_TOLERANCE = 0.5;
// Outline smoothing rounds corners by at most this many px.
const MAX_CUT = 3;

async function stage<T>(
  cache: Cached<T>,
  key: string,
  run: () => T | Promise<T>,
  time: (ms: number | null) => void,
): Promise<{ key: string; value: T }> {
  if (cache && cache.key === key) {
    time(null);
    return cache;
  }
  const t0 = performance.now();
  const value = await run();
  time(Math.round(performance.now() - t0));
  return { key, value };
}

async function handle(req: PipelineRequest): Promise<PipelineResponse> {
  const { settings: s } = req;
  const t0 = performance.now();
  const timings = {} as StageTimings;

  if (req.file) {
    photo = { key: req.imageKey, value: req.file };
    const px = req.pixels;
    saved = px
      ? { key: imageCacheKey(req.imageKey, px.crop), value: { width: px.width, height: px.height, data: new Uint8ClampedArray(px.data) } }
      : null;
  }
  if (photo?.key !== req.imageKey) {
    return { type: "error", requestId: req.requestId, needsFile: true, message: "Photo not loaded" };
  }
  // Every later stage is keyed by the photo and its crop.
  const imageKey = imageCacheKey(req.imageKey, s.crop);
  const file = photo.value;
  const pixels = saved?.key === imageKey ? saved.value : null;
  image = await stage(
    image,
    imageKey,
    () => pixels ?? loadImage(file, undefined, undefined, s.crop),
    (ms) => (timings.load = ms),
  );

  const kSmooth =
    s.smoother === "slic" ? `${imageKey}|slic${s.slicSize}` : `${imageKey}|r${s.radius}|b${s.blur}`;
  smoothed = await stage(
    smoothed,
    kSmooth,
    () => (s.smoother === "slic" ? slic(image!.value, { size: s.slicSize }).image : smoothForBlocks(image!.value, s.radius, s.blur)),
    (ms) => (timings.smooth = ms),
  );

  const kQuant =
    s.palette === "meanshift" ? `${kSmooth}|ms${s.bandwidth}|k${s.k}` : `${kSmooth}|k${s.k}|s${s.seed}|sep${s.separation ?? ""}`;
  quantized = await stage(
    quantized,
    kQuant,
    () =>
      s.palette === "meanshift"
        ? meanShift(smoothed!.value, { bandwidth: s.bandwidth, maxColours: s.k })
        : quantize(smoothed!.value, s.k, s.seed, s.separation === undefined ? {} : { minSeparation: s.separation }),
    (ms) => (timings.quantize = ms),
  );

  const kClean = `${kQuant}|m${s.minAreaPercent}`;
  cleaned = await stage(
    cleaned,
    kClean,
    () => cleanRegions(quantized!.value, quantized!.value.clusters, s.minAreaPercent),
    (ms) => (timings.clean = ms),
  );

  // Each colour as it looks in the photo (lightly smoothed), not the
  // k-means centre of the heavily smoothed image. Blocks, values and the
  // palette all use these, so they show the same colours.
  const c = cleaned.value;
  targets = await stage(
    targets,
    kClean,
    () => {
      photoSmoothed = photoSmoothed?.key === imageKey
        ? photoSmoothed
        : { key: imageKey, value: kuwahara(image!.value, SWATCH_RADIUS) };
      return clusterMeans(recount(quantized!.value.clusters, c.labels), c.labels, photoSmoothed.value);
    },
    (ms) => (timings.swatch = ms),
  );
  const clusters = targets.value;
  // Value study for the lab: the photo smoothed like the Clusters style (whatever style
  // the blocks use, so Regions don't give blocky values), in five greys. Its range
  // also sets the colours' dark / mid / light bands.
  valueStudy = await stage(valueStudy, imageKey, () => {
    const sm = smoothForBlocks(image!.value, DEFAULT_PIPELINE_SETTINGS.radius, DEFAULT_PIPELINE_SETTINGS.blur);
    return { image: valueMap(sm), range: lightnessRange(sm) };
  }, (ms) => (timings.study = ms));
  // Dark / mid / light on the same scale as the study.
  values = await stage(values, kClean, () => valueBands(clusters, {}, valueStudy!.value.range), (ms) => (timings.values = ms));

  const kSketch = `${kClean}|t${s.tolerance}|a${s.sketchAreaPercent}`;
  sketch = await stage(
    sketch,
    kSketch,
    () => {
      const shapes = sketchRegions(c, quantized!.value.clusters, { minAreaPercent: s.sketchAreaPercent });
      const borders = traceBorders(shapes.regionMap, c.width, c.height, {
        tolerance: s.tolerance * SKETCH_SIMPLIFY,
      });
      return { borders, shapes: shapes.regions.length };
    },
    (ms) => (timings.sketch = ms),
  );

  // Pencil lines from the edges in the photo itself, for the sketch step.
  drawing = await stage(
    drawing,
    imageKey,
    () => renderDrawing(contourDrawing(image!.value), image!.value.width, image!.value.height),
    (ms) => (timings.drawing = ms),
  );

  // Watercolour has no white paint: tints come from water and the paper.
  const paints = isOpaque(s.medium) ? s.paintSet : watercolourSet(s.paintSet);
  const kPalette = `${kClean}|${paintSetKey(paints)}|x${s.mixes ?? ""}`;
  palette = await stage(
    palette,
    kPalette,
    () => buildPalette(clusters, paints, s.mixes === undefined ? {} : { maxSwatches: s.mixes }),
    (ms) => (timings.palette = ms),
  );

  // Colour-block shapes for the step layers: a near-exact fill (no
  // smoothing, so neighbours tile without gaps) and a smoothed outline.
  outlines = await stage(
    outlines,
    `${kClean}|t${s.tolerance}`,
    () =>
      marchingSquares(c.regionMap, c.width, c.height, c.regions.length).map((rings) => {
        const path = (tolerance: number, smoothing: number) =>
          ringsToPath(
            rings
              .map((r) => simplifyRing(r, tolerance))
              .filter((r) => r.length >= 3)
              .map((r) => chaikin(r, smoothing, MAX_CUT)),
          );
        return { fill: path(FILL_TOLERANCE, 0), d: path(s.tolerance, DEFAULT_OUTLINE_OPTIONS.smoothing) };
      }),
    (ms) => (timings.outlines = ms),
  );
  steps = await stage(
    steps,
    `${kPalette}|${s.medium}`,
    () => buildSteps(c.regions, palette!.value, s.medium),
    (ms) => (timings.steps = ms),
  );

  const tr = performance.now();
  // Merged clusters share one swatch, so blocks show exactly the palette;
  // with mixes, the picture keeps every tone and only the list is grouped.
  const painted = s.mixes === undefined ? withSwatchColours(clusters, palette.value) : clusters;
  const swatchOf = new Map<number, string>();
  for (const sw of palette.value) for (const ci of sw.clusters) swatchOf.set(ci, sw.id);
  const blocks = renderClusters(c.labels, c.width, c.height, painted);
  const layers: LayerRegion[] = c.regions.map((r, i) => ({
    id: r.id,
    ...outlines!.value[i],
    hex: painted[r.cluster].hex.toUpperCase(),
    swatchId: swatchOf.get(r.cluster),
  }));
  timings.render = Math.round(performance.now() - tr);

  const info: ClusterInfo[] = clusters.map((cl, i) => ({ ...cl, ...values!.value[i] }));
  const result: PipelineResult = {
    type: "result",
    requestId: req.requestId,
    imageKey: req.imageKey,
    pixelsKey: imageKey,
    width: c.width,
    height: c.height,
    // Copies: the cached arrays must stay usable after the transfer.
    original: image.value.data.slice().buffer,
    smoothed: smoothed.value.data.slice().buffer,
    blocks: blocks.data.buffer as ArrayBuffer,
    // Copies: the cached arrays must stay usable after the transfer.
    values: valueStudy.value.image.data.slice().buffer,
    drawing: drawing.value.data.slice().buffer,
    sketch: sketch.value.borders.d,
    sketchShapes: sketch.value.shapes,
    clusters: info,
    palette: palette.value,
    regionCount: c.regions.length,
    maxMixes: groupClusters(clusters).length,
    steps: steps.value,
    layers,
    timings,
    totalMs: Math.round(performance.now() - t0),
  };
  return result;
}

/** One colour's recipe, from the same tables of mixes as the palette's. */
function answerRecipe(req: RecipeRequest): RecipeResponse {
  try {
    return { type: "recipe", requestId: req.requestId, recipe: findRecipe(req.hex, req.paintSet) };
  } catch {
    return { type: "recipe", requestId: req.requestId, recipe: null };
  }
}

self.onmessage = async (event: MessageEvent<PipelineRequest | RecipeRequest>) => {
  const req = event.data;
  if (req.type === "recipe") {
    self.postMessage(answerRecipe(req));
    return;
  }
  if (req.type !== "run") return;
  try {
    const res = await handle(req);
    if (res.type === "result") {
      self.postMessage(res, [res.original, res.smoothed, res.blocks, res.values, res.drawing]);
    } else {
      self.postMessage(res);
    }
  } catch (err) {
    const response: PipelineResponse = {
      type: "error",
      requestId: req.requestId,
      message: err instanceof Error ? err.message : String(err),
    };
    self.postMessage(response);
  }
};
