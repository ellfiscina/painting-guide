import { gaussianBlur } from "./blur";
import { imageToOklab } from "./colour";
import { kuwahara } from "./kuwahara";
import { enlarge, shrink } from "./resize";
import { MAX_EDGE } from "./size";
import type { RgbaImage } from "./types";

export type DrawingOptions = {
  /** Blur in px of the fine edge scale; bigger gives fewer, softer lines. */
  sigma: number;
  /** The coarse scale is sigma * k (1.6 approximates a Laplacian of Gaussian). */
  k: number;
  /**
   * How much of the lightness difference across an edge makes a full-dark
   * line. Lower draws more, fainter edges.
   */
  strength: number;
  /** Edges weaker than this (OKLab L units) are left out. */
  threshold: number;
  /** Line specks smaller than this many px are removed. */
  minSpeck: number;
  /** Smoothing in px of the edge directions. */
  flowSigma: number;
  /** Length in px over which lines are averaged along the edge. */
  lineSigma: number;
  /** A line is kept only if some part of it reaches this ink, 0 to 1. */
  strongFrom: number;
  /** Weight of hue and chroma edges against lightness edges. */
  chromaWeight: number;
  /**
   * Strong-edge response (OKLab units) of a crisp photo. Photos whose
   * strongest edges are weaker get a lower threshold, in proportion.
   */
  contrastRef: number;
  /** The threshold is never scaled below this share. */
  minScale: number;
};

export const DEFAULT_DRAWING_OPTIONS: DrawingOptions = {
  sigma: 0.9,
  k: 1.6,
  strength: 0.025,
  threshold: 0.005,
  minSpeck: 30,
  flowSigma: 3,
  lineSigma: 5,
  strongFrom: 1,
  chromaWeight: 0.5,
  contrastRef: 0.04,
  minScale: 0.2,
};

/**
 * Pencil-style contour drawing from the edges in a photo, for the sketch
 * step: a flow-based difference of Gaussians (Kang, Lee and Chui 2007, with
 * the smoothed structure tensor of Kyprianidis and Döllner 2008 for the edge
 * directions), on OKLab lightness.
 *
 * 1. Edge direction per pixel from the structure tensor, smoothed so
 *    neighbouring pixels on one edge agree.
 * 2. Across each edge: a 1D difference of Gaussians. It is positive on the
 *    darker side of an edge, so each edge gets one line, not two.
 * 3. Along each edge: the response is averaged over a short curve that
 *    follows the edge direction. Responses that line up (a grass blade, a
 *    mushroom cap) add up into a stroke; texture noise that does not line up
 *    averages away.
 *
 * Line weight follows the edge's contrast. Isolated specks are removed.
 * Returns ink coverage per pixel, 0 (paper) to 255 (full line).
 */
export function contourDrawing(image: RgbaImage, options: Partial<DrawingOptions> = {}): Uint8Array {
  const o = { ...DEFAULT_DRAWING_OPTIONS, ...options };
  const { width: w, height: h } = image;
  const n = w * h;
  const { L, A, B } = imageToOklab(image.data);
  const cw = o.chromaWeight;
  const { tx, ty } = edgeFlow(
    [L, A, B].map((ch) => gaussianBlur(ch, w, h, 0.5)),
    [1, cw, cw],
    w, h, o.flowSigma,
  );

  // Bilinear sample of a channel at (x, y), clamped to the image.
  const sample = (src: Float32Array, x: number, y: number) => {
    x = x < 0 ? 0 : x > w - 1 ? w - 1 : x;
    y = y < 0 ? 0 : y > h - 1 ? h - 1 : y;
    const x0 = x | 0, y0 = y | 0;
    const x1 = x0 + 1 < w ? x0 + 1 : x0, y1 = y0 + 1 < h ? y0 + 1 : y0;
    const fx = x - x0, fy = y - y0;
    const a = src[y0 * w + x0] + (src[y0 * w + x1] - src[y0 * w + x0]) * fx;
    const b = src[y1 * w + x0] + (src[y1 * w + x1] - src[y1 * w + x0]) * fx;
    return a + (b - a) * fy;
  };

  // 2. DoG across the edge (along the gradient, perpendicular to the flow).
  const sc = o.sigma, ss = o.sigma * o.k;
  const rc = Math.ceil(ss * 3);
  const gc: number[] = [], gs: number[] = [];
  let sumC = 0, sumS = 0;
  for (let t = -rc; t <= rc; t++) {
    gc.push(Math.exp((-t * t) / (2 * sc * sc)));
    gs.push(Math.exp((-t * t) / (2 * ss * ss)));
    sumC += gc[gc.length - 1];
    sumS += gs[gs.length - 1];
  }
  const dog = new Float32Array(n);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const gx = -ty[i], gy = tx[i];
      let c = 0, s = 0, ca = 0, sa = 0, cb = 0, sb = 0;
      for (let t = -rc; t <= rc; t++) {
        const px = x + gx * t, py = y + gy * t;
        const v = sample(L, px, py);
        c += v * gc[t + rc];
        s += v * gs[t + rc];
        if (cw > 0) {
          const va = sample(A, px, py), vb = sample(B, px, py);
          ca += va * gc[t + rc];
          sa += va * gs[t + rc];
          cb += vb * gc[t + rc];
          sb += vb * gs[t + rc];
        }
      }
      // Positive where the centre is darker than its surroundings. A change
      // of hue at equal lightness (an orange on a brown table) counts too.
      dog[i] = s / sumS - c / sumC
        + (cw > 0 ? cw * Math.hypot(sa / sumS - ca / sumC, sb / sumS - cb / sumC) : 0);
    }

  // 3. Average along the flow curve, both ways from each pixel.
  const sm = o.lineSigma;
  const steps = Math.ceil(sm * 2.5);
  const gm: number[] = [];
  for (let t = 0; t <= steps; t++) gm.push(Math.exp((-t * t) / (2 * sm * sm)));
  const line = new Float32Array(n);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let acc = dog[i] * gm[0], wsum = gm[0];
      for (const dir of [1, -1]) {
        let px = x + 0.5, py = y + 0.5;
        let vx = tx[i] * dir, vy = ty[i] * dir;
        for (let t = 1; t <= steps; t++) {
          px += vx;
          py += vy;
          if (px < 0 || py < 0 || px >= w || py >= h) break;
          const j = (py | 0) * w + (px | 0);
          // Keep going the same way: flip the next direction if it reverses.
          let nx = tx[j], ny = ty[j];
          if (nx * vx + ny * vy < 0) {
            nx = -nx;
            ny = -ny;
          }
          vx = nx;
          vy = ny;
          acc += sample(dog, px - 0.5, py - 0.5) * gm[t];
          wsum += gm[t];
        }
      }
      line[i] = acc / wsum;
    }

  // Soft photos (mist, haze) have weak edges everywhere: scale the
  // threshold and full-dark strength down to the photo's own strongest
  // edges, so they still get a drawing. Crisp photos are left as they are.
  const scale = contrastScale(line, o.contrastRef, o.minScale);
  const threshold = o.threshold * scale, strength = o.strength * scale;
  const ink = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const d = line[i] - threshold;
    if (d > 0) ink[i] = Math.max(1, Math.min(255, Math.round((255 * d) / strength)));
  }
  keepStrokes(ink, w, h, o.minSpeck, Math.round(255 * o.strongFrom));
  return ink;
}

/**
 * How much weaker this photo's edges are than a crisp photo's, 0..1: the
 * 99.5th percentile of the positive line responses against `ref`, never
 * below `min`.
 */
export function contrastScale(line: Float32Array, ref: number, min: number): number {
  const pos: number[] = [];
  for (let i = 0; i < line.length; i++) if (line[i] > 0) pos.push(line[i]);
  if (pos.length === 0) return 1;
  pos.sort((a, b) => a - b);
  const p = pos[Math.min(pos.length - 1, Math.floor(pos.length * 0.995))];
  return Math.max(min, Math.min(1, p / ref));
}

/**
 * Edge tangent per pixel (unit vector along the edge) from the structure
 * tensor of the weighted channels, smoothed with a Gaussian of `sigma` px.
 */
export function edgeFlow(
  channels: Float32Array[],
  weights: number[],
  w: number,
  h: number,
  sigma: number,
): { tx: Float32Array; ty: Float32Array } {
  const n = w * h;
  const exx = new Float32Array(n), eyy = new Float32Array(n), exy = new Float32Array(n);
  channels.forEach((L, c) => {
  const k = weights[c] * weights[c];
  if (k === 0) return;
  const at = (x: number, y: number) =>
    L[(y < 0 ? 0 : y >= h ? h - 1 : y) * w + (x < 0 ? 0 : x >= w ? w - 1 : x)];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      // Sobel.
      const gx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1)
        - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1)) / 8;
      const gy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1)
        - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1)) / 8;
      const i = y * w + x;
      exx[i] += k * gx * gx;
      eyy[i] += k * gy * gy;
      exy[i] += k * gx * gy;
    }
  });
  const sxx = gaussianBlur(exx, w, h, sigma);
  const syy = gaussianBlur(eyy, w, h, sigma);
  const sxy = gaussianBlur(exy, w, h, sigma);
  const tx = new Float32Array(n), ty = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const e = sxx[i], f = sxy[i], g = syy[i];
    // Minor eigenvector: along the edge.
    const l2 = (e + g) / 2 - Math.sqrt(((e - g) / 2) ** 2 + f * f);
    let vx = l2 - g, vy = f;
    let len = Math.hypot(vx, vy);
    if (len < 1e-12) {
      vx = f;
      vy = l2 - e;
      len = Math.hypot(vx, vy);
    }
    if (len < 1e-12) {
      tx[i] = 1;
      ty[i] = 0;
    } else {
      tx[i] = vx / len;
      ty[i] = vy / len;
    }
  }
  return { tx, ty };
}

/**
 * Hysteresis, as in Canny edge detection: an 8-connected group of inked
 * pixels stays only if it has at least minSize pixels and reaches `strong`
 * somewhere. Faint lines that continue a strong one are kept, faint texture
 * on its own is not.
 */
function keepStrokes(ink: Uint8Array, w: number, h: number, minSize: number, strong: number) {
  const seen = new Uint8Array(ink.length);
  const stack = new Int32Array(ink.length);
  const group: number[] = [];
  for (let start = 0; start < ink.length; start++) {
    if (!ink[start] || seen[start]) continue;
    let top = 0;
    stack[top++] = start;
    seen[start] = 1;
    group.length = 0;
    let peak = 0;
    while (top) {
      const p = stack[--top];
      group.push(p);
      if (ink[p] > peak) peak = ink[p];
      const x = p % w, y = (p - x) / w;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const q = yy * w + xx;
          if (ink[q] && !seen[q]) {
            seen[q] = 1;
            stack[top++] = q;
          }
        }
    }
    if (group.length < minSize || peak < strong) for (const p of group) ink[p] = 0;
  }
}

/** How much the sketch step draws: the main contours, or every strong edge. */
export type SketchDetail = "shapes" | "detailed";
export const SKETCH_DETAILS: readonly SketchDetail[] = ["shapes", "detailed"];

/**
 * Big shapes are found on the photo shrunk to about this many px on the long
 * edge. At that size leaves, grass and ripples are a pixel or less and blur
 * away, while a tree against the sky, a hill line or a shore are still
 * clear edges.
 */
export const SHAPES_EDGE = 200;
/**
 * Kuwahara radius applied after enlarging, which flattens what texture is
 * left. Done at full size: at the small size its square windows, enlarged,
 * leave right-angled steps that the drawing traces as boxes.
 */
const SHAPES_SMOOTHING = 5;
/**
 * Big shapes: only long strokes (minSpeck is for a MAX_EDGE photo and
 * scales with the long edge), and hue counts as much as lightness, because
 * a big shape's edge is often a change of colour at similar lightness (an
 * orange tree on a blue sky, a green hill on grey water).
 */
export const SHAPES_DRAWING_OPTIONS: Partial<DrawingOptions> = {
  threshold: 0.008,
  minSpeck: 300,
  lineSigma: 8,
  chromaWeight: 1,
};

/**
 * The sketch-step drawing at a level of detail: "detailed" is contourDrawing
 * on the photo; "shapes" shrinks the photo to about SHAPES_EDGE px, enlarges
 * it back, smooths it and draws on that, keeping only long strokes, so
 * the lines are the main outlines but stay thin and in place.
 */
export function sketchDrawing(image: RgbaImage, detail: SketchDetail): Uint8Array {
  if (detail !== "shapes") return contourDrawing(image);
  const factor = Math.max(1, Math.round(Math.max(image.width, image.height) / SHAPES_EDGE));
  const coarse = kuwahara(enlarge(shrink(image, factor), factor, image.width, image.height), SHAPES_SMOOTHING);
  const scale = Math.max(image.width, image.height) / MAX_EDGE;
  return contourDrawing(coarse, {
    ...SHAPES_DRAWING_OPTIONS,
    minSpeck: Math.max(DEFAULT_DRAWING_OPTIONS.minSpeck, Math.round(SHAPES_DRAWING_OPTIONS.minSpeck! * Math.min(1, scale))),
  });
}

/** Ink coverage as pencil lines in `colour` on white paper. */
export function renderDrawing(
  ink: Uint8Array,
  width: number,
  height: number,
  colour: [number, number, number] = [42, 36, 32],
): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < ink.length; i++) {
    const a = ink[i] / 255;
    data[i * 4] = 255 + (colour[0] - 255) * a;
    data[i * 4 + 1] = 255 + (colour[1] - 255) * a;
    data[i * 4 + 2] = 255 + (colour[2] - 255) * a;
    data[i * 4 + 3] = 255;
  }
  return { width, height, data };
}
