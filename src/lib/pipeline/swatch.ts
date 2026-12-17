import { imageToOklab, oklabToRgb } from "./colour";
import type { Cluster, RgbaImage } from "./types";

/**
 * Swatch colours taken from the photo rather than from the image k-means ran
 * on: for each cluster, the mean OKLab of its pixels in `image` (pass a
 * lightly smoothed copy of the original, e.g. Kuwahara radius 1). Heavy
 * smoothing pulls colours towards grey; this keeps the photo's saturation.
 *
 * Returns copies of `clusters` with oklab/rgb/hex replaced. A cluster with
 * no pixels keeps its colour.
 */
export function clusterMeans(clusters: Cluster[], labels: Uint8Array, image: RgbaImage): Cluster[] {
  const n = clusters.length;
  const sl = new Float64Array(n);
  const sa = new Float64Array(n);
  const sb = new Float64Array(n);
  const count = new Uint32Array(n);
  const { L, A, B } = imageToOklab(image.data);
  for (let i = 0; i < labels.length; i++) {
    const c = labels[i];
    sl[c] += L[i];
    sa[c] += A[i];
    sb[c] += B[i];
    count[c]++;
  }
  return clusters.map((c) => {
    const k = count[c.index];
    if (k === 0) return { ...c };
    const oklab = { l: sl[c.index] / k, a: sa[c.index] / k, b: sb[c.index] / k };
    const { rgb, hex } = oklabToRgb(oklab);
    return { ...c, oklab, rgb, hex };
  });
}
