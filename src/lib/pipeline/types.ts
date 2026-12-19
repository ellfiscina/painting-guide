// Shared pipeline types. Plain data only, so they cross the worker boundary
// and work in Node tests (ImageData satisfies RgbaImage structurally).

/** An RGBA image: 4 bytes per pixel, row-major. */
export type RgbaImage = {
  width: number;
  height: number;
  data: Uint8ClampedArray;
};

/**
 * How the colour blocks are shaped, as the app offers it:
 * - clusters: smooth, rounded shapes (Kuwahara and a light blur)
 * - poster: finer detail, crisper edges (a small Kuwahara, smaller blocks)
 * - regions: shapes follow the photo's edges (SLIC superpixels)
 */
export type BlockStyle = "clusters" | "poster" | "regions";
export const BLOCK_STYLES: readonly BlockStyle[] = ["clusters", "poster", "regions"];

export type Oklab = { l: number; a: number; b: number };

export type Cluster = {
  /** Index into the clusters array; equals the value in the label map. */
  index: number;
  oklab: Oklab;
  rgb: [number, number, number];
  hex: string;
  /** Number of pixels with this label. */
  count: number;
};

export type LabelMap = {
  width: number;
  height: number;
  /** One cluster index per pixel. */
  labels: Uint8Array;
};

export type Rect = { x: number; y: number; width: number; height: number };

export type Region = {
  id: number;
  cluster: number;
  /** Pixel count. */
  area: number;
  bbox: Rect;
  centroid: { x: number; y: number };
};
