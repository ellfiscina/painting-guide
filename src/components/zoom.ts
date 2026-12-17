// Pinch-zoom and pan maths for the painting canvas. Pure functions.
// A view maps content to screen: screen = content * scale + (x, y), in the
// px of a w x h viewport, with the content filling the viewport at scale 1.

export type View = { scale: number; x: number; y: number };
export type Pt = { x: number; y: number };

export const IDENTITY: View = { scale: 1, x: 0, y: 0 };
export const MAX_SCALE = 6;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Keeps the scale in 1..max and the content covering the viewport. */
export function clampView(v: View, w: number, h: number, max = MAX_SCALE): View {
  const scale = clamp(v.scale, 1, max);
  return { scale, x: clamp(v.x, w - w * scale, 0), y: clamp(v.y, h - h * scale, 0) };
}

/** Zooms by `factor` keeping the content under point p still. */
export function zoomAt(v: View, factor: number, p: Pt, w: number, h: number, max = MAX_SCALE): View {
  const scale = clamp(v.scale * factor, 1, max);
  const k = scale / v.scale;
  return clampView({ scale, x: p.x - (p.x - v.x) * k, y: p.y - (p.y - v.y) * k }, w, h, max);
}

/**
 * Two fingers moved from (a0, b0) to (a, b): scale by the change in their
 * distance and move with their midpoint, starting from view `start`.
 */
export function pinch(start: View, a0: Pt, b0: Pt, a: Pt, b: Pt, w: number, h: number, max = MAX_SCALE): View {
  const d0 = Math.hypot(b0.x - a0.x, b0.y - a0.y) || 1;
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const m0 = { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 };
  const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const scale = clamp((start.scale * d) / d0, 1, max);
  const k = scale / start.scale;
  return clampView({ scale, x: m.x - (m0.x - start.x) * k, y: m.y - (m0.y - start.y) * k }, w, h, max);
}

export function pan(start: View, dx: number, dy: number, w: number, h: number): View {
  return clampView({ ...start, x: start.x + dx, y: start.y + dy }, w, h);
}
