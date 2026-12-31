import type { Pt } from "./zoom";

/** Clear space between the fingertip and the magnifier, in px. */
export const LOUPE_GAP = 44;

/**
 * Where to draw the magnifier (its centre) for a finger at `p` in a w x h
 * box: above the finger, or beside it, towards the middle, near the top edge
 * where it would not fit. Always kept inside the box.
 */
export function loupePlace(p: Pt, w: number, h: number, size: number): Pt {
  const r = size / 2;
  const inside = (v: number, n: number) => Math.min(Math.max(v, r), Math.max(r, n - r));
  const above = p.y - LOUPE_GAP - r;
  if (above >= r) return { x: inside(p.x, w), y: above };
  const side = p.x > w / 2 ? -1 : 1;
  return { x: inside(p.x + side * (LOUPE_GAP + r), w), y: inside(above, h) };
}
