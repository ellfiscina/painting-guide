"use client";

import { useRef, useState } from "react";
import { clampCrop, isFullCrop, FULL_CROP, type Crop } from "@/lib/pipeline/size";
import { Fit } from "./ui";

type Corner = "tl" | "tr" | "bl" | "br" | "move";

/**
 * The whole photo with the crop marked by four corners. Dragging a corner
 * resizes the crop, dragging inside moves it; the pipeline sees the new crop
 * when the finger lifts.
 */
export function PhotoCrop({ url, crop, editable, onCrop }: {
  url: string | null; crop: Crop; editable: boolean; onCrop: (c: Crop) => void;
}) {
  const [aspect, setAspect] = useState<number | null>(null);
  const [draft, setDraft] = useState<Crop | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ corner: Corner; x: number; y: number; start: Crop } | null>(null);
  const c = draft ?? crop;

  const down = (e: React.PointerEvent<HTMLElement>) => {
    const corner = e.currentTarget.dataset.corner as Corner | undefined;
    if (!editable || !corner) return;
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    drag.current = { corner, x: e.clientX, y: e.clientY, start: c };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    const el = box.current;
    if (!d || !el) return;
    const r = el.getBoundingClientRect();
    const dx = (e.clientX - d.x) / r.width;
    const dy = (e.clientY - d.y) / r.height;
    const s = d.start;
    let next: Crop;
    if (d.corner === "move") next = { ...s, x: s.x + dx, y: s.y + dy };
    else {
      let [x0, y0, x1, y1] = [s.x, s.y, s.x + s.w, s.y + s.h];
      if (d.corner.includes("l")) x0 = Math.min(x1 - 0.1, Math.max(0, x0 + dx));
      if (d.corner.includes("r")) x1 = Math.max(x0 + 0.1, Math.min(1, x1 + dx));
      if (d.corner.includes("t")) y0 = Math.min(y1 - 0.1, Math.max(0, y0 + dy));
      if (d.corner.includes("b")) y1 = Math.max(y0 + 0.1, Math.min(1, y1 + dy));
      next = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    setDraft(clampCrop(next));
  };
  const up = () => {
    if (drag.current && draft) onCrop(draft);
    drag.current = null;
    setDraft(null);
  };

  return (
    <Fit aspect={aspect ?? 1}>
      {url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="Your photo" draggable={false}
          onLoad={(e) => setAspect(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)}
          className={`block h-full w-full select-none rounded-2xl object-cover ${aspect ? "" : "opacity-0"}`} />
      )}
      {aspect && (
        <div ref={box} className="absolute inset-0 overflow-hidden rounded-2xl" onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <div onPointerDown={down} data-corner="move"
            className={`absolute touch-none ${editable ? "cursor-move" : ""}`}
            style={{
              left: `${c.x * 100}%`, top: `${c.y * 100}%`, width: `${c.w * 100}%`, height: `${c.h * 100}%`,
              boxShadow: isFullCrop(c) ? undefined : "0 0 0 9999px rgb(37 48 42 / 0.55)",
            }}>
            {editable && (["tl", "tr", "bl", "br"] as const).map((k) => (
              <div key={k} onPointerDown={down} data-corner={k} aria-hidden
                className={`absolute h-14 w-14 touch-none ${k[0] === "t" ? "top-0" : "bottom-0"} ${k[1] === "l" ? "left-0" : "right-0"} ${
                  k === "tl" || k === "br" ? "cursor-nwse-resize" : "cursor-nesw-resize"}`}>
                <svg viewBox="0 0 34 34" className="absolute h-[34px] w-[34px]"
                  style={{ [k[0] === "t" ? "top" : "bottom"]: 10, [k[1] === "l" ? "left" : "right"]: 10, transform: `scale(${k[1] === "l" ? 1 : -1}, ${k[0] === "t" ? 1 : -1})` }}>
                  <path d="M2 32V2h30" fill="none" stroke="#FCFDFB" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
            ))}
          </div>
          {editable && !isFullCrop(crop) && !draft && (
            <button type="button" onClick={() => onCrop(FULL_CROP)}
              className="absolute left-3 top-3 min-h-12 rounded-full bg-surface/90 px-4 text-[15px] font-medium shadow">
              Reset crop
            </button>
          )}
        </div>
      )}
    </Fit>
  );
}
