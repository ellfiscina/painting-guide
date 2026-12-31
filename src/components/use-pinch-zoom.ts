"use client";

import { useCallback, useEffect, useRef } from "react";
import { IDENTITY, pan, pinch, zoomAt, type Pt, type View } from "./zoom";

const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_PX = 30;
/** A finger that moves less than this is a tap, not a drag. */
const TAP_SLOP = 8;

/**
 * Pinch to zoom and drag to pan the `content` element inside `viewport`.
 * Double-tap (or double-click) resets; on a picture at full size it zooms
 * in 2.5x where tapped. Ctrl/trackpad-pinch wheel zooms on desktop. The
 * transform is written straight to the element, so React doesn't re-render.
 *
 * With `oneFinger` off, drags and double taps are left to someone else (the
 * eyedropper): only two fingers and the wheel move the picture.
 */
export function usePinchZoom({ oneFinger = true }: { oneFinger?: boolean } = {}) {
  const single = useRef(oneFinger);
  useEffect(() => { single.current = oneFinger; }, [oneFinger]);
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const view = useRef<View>(IDENTITY);

  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /**
   * Moves the content. SVG lines inside read --zoom to keep their on-screen
   * width (see SceneSvg); changing it restyles every path, so during a
   * gesture (`moving`) it waits until the fingers lift.
   */
  const apply = useCallback((v: View, moving = false) => {
    view.current = v;
    const el = content.current;
    if (!el) return;
    el.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.scale})`;
    if (settleTimer.current) clearTimeout(settleTimer.current);
    const settle = () => el.style.setProperty("--zoom", String(view.current.scale));
    if (moving) settleTimer.current = setTimeout(settle, 150);
    else settle();
  }, []);
  const reset = useCallback(() => apply(IDENTITY), [apply]);

  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const pointers = new Map<number, Pt>();
    let start: { view: View; a: Pt; b?: Pt } | null = null;
    let moved = false;
    let lastTap: { t: number; p: Pt } | null = null;

    const local = (e: PointerEvent | WheelEvent | MouseEvent): Pt => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const size = () => ({ w: el.clientWidth, h: el.clientHeight });
    const restart = () => {
      const [a, b] = [...pointers.values()];
      start = a ? { view: view.current, a, b } : null;
    };
    const toggle = (p: Pt) => {
      const { w, h } = size();
      apply(view.current.scale > 1.01 ? IDENTITY : zoomAt(view.current, 2.5, p, w, h));
    };

    const down = (e: PointerEvent) => {
      el.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, local(e));
      if (pointers.size === 1) moved = false;
      restart();
    };
    const move = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId) || !start) return;
      const p = local(e);
      pointers.set(e.pointerId, p);
      const { w, h } = size();
      const [a, b] = [...pointers.values()];
      if (b && start.b) {
        moved = true;
        apply(pinch(start.view, start.a, start.b, a, b, w, h), true);
      } else if (!start.b) {
        const dx = a.x - start.a.x;
        const dy = a.y - start.a.y;
        if (Math.hypot(dx, dy) > TAP_SLOP) moved = true;
        if (single.current && view.current.scale > 1) apply(pan(start.view, dx, dy, w, h), true);
      }
    };
    const up = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      const p = local(e);
      const wasSingle = pointers.size === 1;
      pointers.delete(e.pointerId);
      restart();
      if (!single.current) lastTap = null;
      if (!single.current || !wasSingle || moved || e.pointerType === "mouse" || e.type === "pointercancel") return;
      const now = performance.now();
      if (lastTap && now - lastTap.t < DOUBLE_TAP_MS && Math.hypot(p.x - lastTap.p.x, p.y - lastTap.p.y) < DOUBLE_TAP_PX) {
        lastTap = null;
        toggle(p);
      } else {
        lastTap = { t: now, p };
      }
    };
    const dbl = (e: MouseEvent) => { if (single.current) toggle(local(e)); };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const { w, h } = size();
      if (e.ctrlKey || e.metaKey) apply(zoomAt(view.current, Math.exp(-e.deltaY / 200), local(e), w, h), true);
      else if (view.current.scale > 1) apply(pan(view.current, -e.deltaX, -e.deltaY, w, h), true);
    };
    // Safari's own pinch would zoom the whole page.
    const gesture = (e: Event) => e.preventDefault();

    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("dblclick", dbl);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("gesturestart", gesture);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("dblclick", dbl);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("gesturestart", gesture);
    };
  }, [apply]);

  return { viewport, content, reset };
}
