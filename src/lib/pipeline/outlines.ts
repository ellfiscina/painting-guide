import simplify from "simplify-js";

export type Point = { x: number; y: number };

export type OutlineOptions = {
  /** simplify-js tolerance in pixels (of the processed image). */
  tolerance: number;
  /** Chaikin smoothing iterations. */
  smoothing: number;
};

export const DEFAULT_OUTLINE_OPTIONS: OutlineOptions = { tolerance: 1.5, smoothing: 2 };

export type Outline = {
  regionId: number;
  /** Closed rings (outer boundary and holes), in image pixel coordinates. */
  rings: Point[][];
  /** SVG path data; use fill-rule="evenodd" so holes stay open. */
  d: string;
};

/**
 * Traces every region's boundary with marching squares, sampling at pixel
 * centres, so contours run along pixel edges and cut corners at 45°.
 * Saddle cells are split, matching the 4-connectivity of the regions.
 * Returns raw closed rings per region id (outer boundary and holes).
 *
 * One pass over the image handles all regions: each cell is solved once for
 * every distinct region among its four corners.
 */
export function marchingSquares(
  regionMap: Int32Array,
  width: number,
  height: number,
  regionCount: number,
): Point[][][] {
  const w = width;
  const h = height;
  const stride = 2 * w + 1; // doubled-coordinate grid width
  const gridSize = stride * (2 * h + 1);
  const next = new Map<number, number>(); // region*gridSize + from -> to
  const starts: number[][] = Array.from({ length: regionCount }, () => []);

  const at = (x: number, y: number) =>
    x < 0 || y < 0 || x >= w || y >= h ? -1 : regionMap[y * w + x];

  const corner = [0, 0, 0, 0];
  const edgeKey = [0, 0, 0, 0];
  const inside = [false, false, false, false];
  for (let cy = -1; cy < h; cy++) {
    for (let cx = -1; cx < w; cx++) {
      corner[0] = at(cx, cy); // TL
      corner[1] = at(cx + 1, cy); // TR
      corner[2] = at(cx + 1, cy + 1); // BR
      corner[3] = at(cx, cy + 1); // BL
      if (corner[0] === corner[1] && corner[1] === corner[2] && corner[2] === corner[3]) continue;
      // Crossing points of the cell's edges, clockwise: T, R, B, L (doubled coords).
      edgeKey[0] = (2 * cy + 1) * stride + (2 * cx + 2);
      edgeKey[1] = (2 * cy + 2) * stride + (2 * cx + 3);
      edgeKey[2] = (2 * cy + 3) * stride + (2 * cx + 2);
      edgeKey[3] = (2 * cy + 2) * stride + (2 * cx + 1);
      for (let c = 0; c < 4; c++) {
        const r = corner[c];
        if (r < 0) continue;
        let seen = false;
        for (let d = 0; d < c; d++) if (corner[d] === r) seen = true;
        if (seen) continue;
        for (let i = 0; i < 4; i++) inside[i] = corner[i] === r;
        // Each entry (out -> in, clockwise) joins the next exit (in -> out)
        // clockwise. Inside stays on the left of the path.
        for (let i = 0; i < 4; i++) {
          if (inside[i] || !inside[(i + 1) & 3]) continue; // not an entry
          for (let j = 1; j <= 4; j++) {
            const e = (i + j) & 3;
            if (inside[e] && !inside[(e + 1) & 3]) {
              next.set(r * gridSize + edgeKey[i], edgeKey[e]);
              starts[r].push(edgeKey[i]);
              break;
            }
          }
        }
      }
    }
  }

  return starts.map((keys, r) => {
    const rings: Point[][] = [];
    const visited = new Set<number>();
    for (const start of keys) {
      if (visited.has(start)) continue;
      const ring: Point[] = [];
      let k = start;
      while (!visited.has(k)) {
        visited.add(k);
        ring.push({ x: (k % stride) / 2, y: Math.floor(k / stride) / 2 });
        const to = next.get(r * gridSize + k);
        if (to === undefined) break;
        k = to;
      }
      rings.push(ring);
    }
    return rings;
  });
}

/**
 * Chaikin corner cutting on a closed ring. Each cut is a quarter of the
 * segment, but at most `maxCut` px: after simplification a straight run
 * (such as the image frame) is one long segment, and an uncapped cut would
 * slice a big corner off the shape.
 */
export function chaikin(ring: Point[], iterations: number, maxCut = Infinity): Point[] {
  let pts = ring;
  for (let it = 0; it < iterations; it++) {
    if (pts.length < 3) return pts;
    const out: Point[] = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % pts.length];
      const len = Math.hypot(q.x - p.x, q.y - p.y);
      const t = len > 0 ? Math.min(0.25, maxCut / len) : 0.25;
      out.push(
        { x: p.x + t * (q.x - p.x), y: p.y + t * (q.y - p.y) },
        { x: q.x - t * (q.x - p.x), y: q.y - t * (q.y - p.y) },
      );
    }
    pts = out;
  }
  return pts;
}

/** Simplifies a closed ring with simplify-js (Douglas-Peucker, high quality). */
export function simplifyRing(ring: Point[], tolerance: number): Point[] {
  if (ring.length < 4 || tolerance <= 0) return ring;
  // simplify-js works on open polylines: close the ring, simplify, reopen.
  const closed = simplify([...ring, ring[0]], tolerance, true);
  closed.pop();
  return closed;
}

export function ringsToPath(rings: Point[][]): string {
  const f = (v: number) => String(Math.round(v * 100) / 100);
  return rings
    .map((ring) => "M" + ring.map((p) => `${f(p.x)} ${f(p.y)}`).join("L") + "Z")
    .join("");
}

/**
 * Region outlines as SVG paths: marching squares, then simplify-js, then
 * Chaikin smoothing. Rings that collapse below 3 points are dropped.
 */
export function traceOutlines(
  regionMap: Int32Array,
  width: number,
  height: number,
  regions: { id: number }[],
  options: Partial<OutlineOptions> = {},
): Outline[] {
  const o = { ...DEFAULT_OUTLINE_OPTIONS, ...options };
  const raw = marchingSquares(regionMap, width, height, regions.length);
  return regions.map(({ id }) => {
    const rings = raw[id]
      .map((ring) => simplifyRing(ring, o.tolerance))
      .filter((ring) => ring.length >= 3)
      .map((ring) => chaikin(ring, o.smoothing));
    return { regionId: id, rings, d: ringsToPath(rings) };
  });
}
