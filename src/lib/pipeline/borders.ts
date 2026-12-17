import simplify from "simplify-js";
import { DEFAULT_OUTLINE_OPTIONS, type OutlineOptions, type Point } from "./outlines";

export type Borders = {
  /** Polylines in image pixel coordinates. Closed loops repeat their first point at the end. */
  lines: Point[][];
  /** SVG path data for all lines (stroke only, no fill). */
  d: string;
};

/**
 * Traces every border between two regions exactly once, for line drawings.
 *
 * Per-region outlines (traceOutlines) draw each shared border twice, once
 * per side, and after simplification the two copies drift apart, so lines
 * look doubled. Here borders are the pixel edges between different regions;
 * they are cut into chains at junctions (where three or more regions meet),
 * and each chain is simplified and smoothed on its own with its end points
 * fixed, so lines still meet at junctions. The image frame is not drawn.
 */
export function traceBorders(
  regionMap: Int32Array,
  width: number,
  height: number,
  options: Partial<OutlineOptions> = {},
): Borders {
  const o = { ...DEFAULT_OUTLINE_OPTIONS, ...options };
  const w = width, h = height;
  const vw = w + 1; // vertices are pixel corners: (w+1) x (h+1)
  const id = (x: number, y: number) => regionMap[y * w + x];
  // Horizontal edge (x,y)-(x+1,y), between pixels (x,y-1) and (x,y).
  const hasH = (x: number, y: number) => y > 0 && y < h && x >= 0 && x < w && id(x, y - 1) !== id(x, y);
  // Vertical edge (x,y)-(x,y+1), between pixels (x-1,y) and (x,y).
  const hasV = (x: number, y: number) => x > 0 && x < w && y >= 0 && y < h && id(x - 1, y) !== id(x, y);
  const seenH = new Uint8Array(w * (h + 1));
  const seenV = new Uint8Array((w + 1) * h);

  // Unvisited edges leaving vertex (x, y), as [nx, ny, mark].
  const exits = (x: number, y: number): [number, number, () => void][] => {
    const out: [number, number, () => void][] = [];
    if (hasH(x, y) && !seenH[y * w + x]) out.push([x + 1, y, () => (seenH[y * w + x] = 1)]);
    if (hasH(x - 1, y) && !seenH[y * w + x - 1]) out.push([x - 1, y, () => (seenH[y * w + x - 1] = 1)]);
    if (hasV(x, y) && !seenV[y * vw + x]) out.push([x, y + 1, () => (seenV[y * vw + x] = 1)]);
    if (hasV(x, y - 1) && !seenV[(y - 1) * vw + x]) out.push([x, y - 1, () => (seenV[(y - 1) * vw + x] = 1)]);
    return out;
  };
  const degree = (x: number, y: number) =>
    +hasH(x, y) + +hasH(x - 1, y) + +hasV(x, y) + +hasV(x, y - 1);
  const isNode = (x: number, y: number) => degree(x, y) !== 2;

  const chains: Point[][] = [];
  const walk = (x: number, y: number, first: [number, number, () => void]) => {
    const pts: Point[] = [{ x, y }];
    let [nx, ny, mark] = first;
    for (;;) {
      mark();
      pts.push({ x: nx, y: ny });
      if (isNode(nx, ny)) break;
      const next = exits(nx, ny);
      if (next.length === 0) break; // closed loop came back to its start
      [nx, ny, mark] = next[0];
    }
    chains.push(pts);
  };

  // Chains that start and end at junctions or loose ends.
  for (let y = 0; y <= h; y++)
    for (let x = 0; x <= w; x++) {
      if (!isNode(x, y)) continue;
      for (let e = exits(x, y); e.length > 0; e = exits(x, y)) walk(x, y, e[0]);
    }
  // What is left are closed loops with no junction (an island in one region).
  for (let y = 0; y <= h; y++)
    for (let x = 0; x <= w; x++) {
      const e = exits(x, y);
      if (e.length > 0) walk(x, y, e[0]);
    }

  const lines = chains
    .map((c) => smoothOpen(simplify(c, o.tolerance, true), o.smoothing))
    .filter((c) => c.length >= 2);
  return { lines, d: linesToPath(lines) };
}

/**
 * Chaikin corner cutting for an open polyline, keeping both end points so
 * chains still meet at junctions. A closed loop (first point equals last)
 * is smoothed all the way round.
 */
export function smoothOpen(pts: Point[], iterations: number): Point[] {
  const closed =
    pts.length > 3 && pts[0].x === pts[pts.length - 1].x && pts[0].y === pts[pts.length - 1].y;
  for (let k = 0; k < iterations && pts.length >= 3; k++) {
    const out: Point[] = closed ? [] : [pts[0]];
    const n = closed ? pts.length - 1 : pts.length - 1;
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[i + 1];
      out.push(
        { x: 0.75 * p.x + 0.25 * q.x, y: 0.75 * p.y + 0.25 * q.y },
        { x: 0.25 * p.x + 0.75 * q.x, y: 0.25 * p.y + 0.75 * q.y },
      );
    }
    if (closed) out.push(out[0]);
    else out.push(pts[pts.length - 1]);
    pts = out;
  }
  return pts;
}

function linesToPath(lines: Point[][]): string {
  const f = (v: number) => String(Math.round(v * 100) / 100);
  return lines.map((l) => "M" + l.map((p) => `${f(p.x)} ${f(p.y)}`).join("L")).join("");
}
