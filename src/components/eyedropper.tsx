"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { pixelAt, sampleColour, sampleRadius } from "@/lib/pipeline/sample";
import { loupePlace } from "./loupe-place";

/** A colour taken from the photo; x and y are fractions of the picture. */
export type Pick = { x: number; y: number; hex: string };

/** Photo pixels across the magnifier (odd, so one is in the middle) and the size each is drawn at. */
const ACROSS = 21;
const CELL = 6;
const VIEW = ACROSS * CELL;
/** How far past the photo's edge (px) a finger still reads the edge; further off lets go of the pick. */
const EDGE = 24;
/** Width of the ring that shows the colour being read. */
const RING = 12;
const SIZE = VIEW + 2 * RING;

type Aim = Pick & { left: number; top: number };

/**
 * Picks a colour from the photo in `viewport`: press, slide to the exact
 * spot with a magnifier beside the finger, let go. A second finger turns the
 * press into a pinch (usePinchZoom, with `oneFinger` off) and picks nothing;
 * neither does letting go well off the photo.
 * Draws only the magnifier; `picture` is the photo's box, moved by the zoom.
 */
export function Eyedropper({ viewport, picture, original, width, height, onPick }: {
  viewport: RefObject<HTMLDivElement | null>;
  picture: RefObject<HTMLDivElement | null>;
  original: ArrayBuffer; width: number; height: number;
  onPick: (pick: Pick) => void;
}) {
  const data = useMemo(() => new Uint8ClampedArray(original), [original]);
  const [aim, setAim] = useState<Aim | null>(null);
  const picked = useRef(onPick);
  useEffect(() => { picked.current = onPick; });

  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const down = new Set<number>();
    /** The press that is picking; it goes on when the finger comes back onto the photo. */
    let pressing: number | null = null;
    let current: Aim | null = null;
    const show = (a: Aim | null) => { current = a; setAim(a); };

    /** Whether a pointer is on the photo, give or take `slack` px. */
    const onPhoto = (e: PointerEvent, slack: number) => {
      const r = picture.current?.getBoundingClientRect();
      return !!r && e.clientX >= r.left - slack && e.clientX <= r.right + slack && e.clientY >= r.top - slack && e.clientY <= r.bottom + slack;
    };
    const stop = () => { pressing = null; show(null); };
    const read = (e: PointerEvent): Aim | null => {
      const r = picture.current?.getBoundingClientRect();
      const v = el.getBoundingClientRect();
      if (!r || !r.width || !r.height) return null;
      const inside = (f: number) => Math.min(1, Math.max(0, f));
      const x = inside((e.clientX - r.left) / r.width);
      const y = inside((e.clientY - r.top) / r.height);
      const at = loupePlace({ x: e.clientX - v.left, y: e.clientY - v.top }, v.width, v.height, SIZE);
      return { x, y, hex: sampleColour(data, width, height, x, y), left: at.x, top: at.y };
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      down.add(e.pointerId);
      if (down.size > 1 || !onPhoto(e, 0)) return stop();
      pressing = e.pointerId;
      show(read(e));
    };
    const onMove = (e: PointerEvent) => {
      if (pressing === e.pointerId) show(onPhoto(e, EDGE) ? read(e) : null);
    };
    const onUp = (e: PointerEvent) => {
      if (!down.delete(e.pointerId) || pressing !== e.pointerId) return;
      if (!current) return stop();
      // The spot the magnifier last showed: lifting a finger often rolls it a little.
      const { x, y, hex } = current;
      stop();
      picked.current({ x, y, hex });
    };
    const onCancel = (e: PointerEvent) => {
      if (down.delete(e.pointerId)) stop();
    };
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onCancel);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onCancel);
      setAim(null);
    };
  }, [viewport, picture, data, width, height]);

  return aim && <Loupe aim={aim} data={data} width={width} height={height} />;
}

/** The photo's pixels around the spot, magnified, in a ring of the colour being read. */
function Loupe({ aim, data, width, height }: { aim: Aim; data: Uint8ClampedArray; width: number; height: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { px, py } = pixelAt(width, height, aim.x, aim.y);
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const out = new ImageData(ACROSS, ACROSS);
    const half = ACROSS >> 1;
    for (let j = 0; j < ACROSS; j++) {
      for (let i = 0; i < ACROSS; i++) {
        const x = px + i - half;
        const y = py + j - half;
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        const from = (y * width + x) * 4;
        out.data.set(data.subarray(from, from + 4), (j * ACROSS + i) * 4);
      }
    }
    ctx.putImageData(out, 0, 0);
  }, [data, width, height, px, py]);
  // The small circle is the spot that is read.
  const spot = (2 * sampleRadius(width, height) + 1) * CELL;
  return (
    <span aria-hidden data-loupe={aim.hex}
      className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-1/2 rounded-full shadow-[0_0_0_2px_var(--color-surface),0_6px_20px_rgb(0_0_0/0.35)]"
      style={{ left: aim.left, top: aim.top, width: SIZE, height: SIZE, background: aim.hex, padding: RING }}>
      <canvas ref={canvas} width={ACROSS} height={ACROSS}
        className="block h-full w-full rounded-full bg-background [image-rendering:pixelated]" />
      <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface shadow-[0_0_0_1px_var(--color-ink)]"
        style={{ width: spot, height: spot }} />
    </span>
  );
}

export function DropperIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
      <path d="M11 7l6 6M13 9l-8.5 8.5L3.5 20.5l3-1L15 11M14 6l2.3-2.3a2.4 2.4 0 0 1 3.4 0l.6.6a2.4 2.4 0 0 1 0 3.4L18 10" />
    </svg>
  );
}
