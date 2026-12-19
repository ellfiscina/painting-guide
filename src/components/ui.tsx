"use client";

// Small building blocks shared by the app screens.

import Link from "next/link";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import type { LayerScene } from "@/lib/steps";

/**
 * Screen frame: top bar, then the content filling the rest of the screen.
 * With `phoneScroll`, an upright phone gets a page that scrolls instead,
 * so content below a picture doesn't squeeze the picture away.
 */
export function Screen({ bar, children, className = "", phoneScroll = false }: {
  bar: ReactNode; children: ReactNode; className?: string; phoneScroll?: boolean;
}) {
  return (
    <main className={`mx-auto flex h-dvh w-full max-w-[1440px] flex-col gap-7 px-6 pb-8 pt-7 sm:px-10 lg:pb-12
      phone:gap-4 phone:px-4 phone:pb-4 phone:pt-3 short:gap-3 short:px-6 short:pb-3 short:pt-3 ${
      phoneScroll ? "phone:h-auto phone:min-h-dvh" : ""}`}>
      <header className="flex h-14 shrink-0 items-center gap-4 phone:h-12 phone:gap-3 short:h-12">{bar}</header>
      <div className={`flex min-h-0 flex-1 ${className}`}>{children}</div>
    </main>
  );
}

/** Round 48 px button with an icon, for back and close. */
export function IconLink({ href, label, children }: { href: string; label: string; children: ReactNode }) {
  return (
    <Link href={href} aria-label={label}
      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-ink transition-colors hover:border-accent">
      {children}
    </Link>
  );
}

export function Title({ children }: { children: ReactNode }) {
  return <h1 className="truncate text-[28px] leading-tight phone:text-[24px] short:text-[24px]">{children}</h1>;
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "outline"; size?: "md" | "lg" };

export function Button({ variant = "outline", size = "lg", className = "", ...rest }: ButtonProps) {
  const look =
    variant === "primary"
      ? "bg-accent text-surface hover:brightness-95"
      : "border border-line bg-surface text-ink hover:border-accent";
  const height = size === "lg" ? "min-h-14 px-7 text-[17px]" : "min-h-12 px-6 text-[15px]";
  return (
    <button type="button" {...rest}
      className={`inline-flex shrink-0 select-none items-center whitespace-nowrap justify-center gap-2 rounded-full font-medium transition disabled:opacity-40 ${look} ${height} ${className}`} />
  );
}

/** The Paint Guide mark: three overlapping paint dots. */
export function Logo() {
  return (
    <Link href="/" className="flex min-h-12 items-center gap-3" aria-label="Paint Guide, start">
      <svg width="36" height="32" viewBox="0 0 36 32" aria-hidden>
        <circle cx="10" cy="22" r="9" fill="#9DB396" />
        <circle cx="26" cy="22" r="9" fill="#E2A0B8" style={{ mixBlendMode: "multiply" }} />
        <circle cx="18" cy="10" r="9" fill="#7D4A86" style={{ mixBlendMode: "multiply" }} />
      </svg>
      <span className="font-heading text-[22px]">Paint Guide</span>
    </Link>
  );
}

export const ArrowLeft = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M16 10H4M9 5l-5 5 5 5" /></svg>
);
export const ArrowRight = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 10h12M11 5l5 5-5 5" /></svg>
);
export const ArrowDown = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M10 4v12M5 11l5 5 5-5" /></svg>
);
export const Close = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" aria-hidden><path d="M4 4l8 8M12 4l-8 8" /></svg>
);
export const Check = () => (
  <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 11.5l4 4 8-9" /></svg>
);

/** A pencil drawn as a line with a dot at its tip. */
export function PencilIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M5 19L19 5" stroke="#25302A" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="5" cy="19" r="2.2" fill="#25302A" />
    </svg>
  );
}

/** Small spinner shown on top of a preview while the pipeline runs. */
export function Working({ show }: { show: boolean }) {
  return (
    <span aria-live="polite" aria-label={show ? "Working" : undefined}
      className={`pointer-events-none absolute right-3 top-3 h-8 w-8 rounded-full bg-surface/90 p-1.5 shadow transition-opacity ${show ? "opacity-100" : "opacity-0"}`}>
      <span className="block h-full w-full animate-spin rounded-full border-2 border-line border-t-accent" />
    </span>
  );
}

/**
 * Fills its parent and centres a child box with the given aspect ratio
 * (width / height), as large as fits.
 */
export function Fit({ aspect, children, className = "" }: { aspect: number; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  let size: { width: number; height: number } | null = null;
  if (box && box.w > 0 && box.h > 0 && aspect > 0) {
    const width = Math.min(box.w, box.h * aspect);
    size = { width, height: width / aspect };
  }
  return (
    <div ref={ref} className={`relative flex h-full min-h-0 w-full min-w-0 items-center justify-center ${className}`}>
      {size && <div className="relative" style={size}>{children}</div>}
    </div>
  );
}

/** An RGBA buffer from the worker, drawn on a canvas that fills its box. */
export function Raster({ width, height, buffer, className = "" }: {
  width: number; height: number; buffer: ArrayBuffer; className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d")?.putImageData(new ImageData(new Uint8ClampedArray(buffer), width, height), 0, 0);
  }, [width, height, buffer]);
  return <canvas ref={ref} className={`block h-full w-full ${className}`} />;
}

/**
 * A layer scene as SVG filling its box. Stroke widths in the scene are
 * screen px: they are turned into user units from the rendered size, and
 * divided by --zoom when a zoomed parent sets it (usePinchZoom). This does
 * not use vector-effect="non-scaling-stroke", which browsers treat
 * differently under CSS transforms.
 */
export function SceneSvg({ scene, onPick, className = "" }: {
  scene: LayerScene;
  /** Called with the key of the tapped path. */
  onPick?: (key: string) => void;
  className?: string;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const [rendered, setRendered] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setRendered(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // User units per screen px at zoom 1.
  const unit = rendered > 0 ? scene.width / rendered : 1;
  const len = (px: number) => `calc(${(px * unit).toFixed(3)}px / var(--zoom, 1))`;
  return (
    <svg ref={ref} viewBox={`0 0 ${scene.width} ${scene.height}`} preserveAspectRatio="none"
      className={`block h-full w-full ${className}`} style={{ background: scene.background }}
      onClick={onPick ? (e) => {
        const key = (e.target as Element).getAttribute("data-key");
        if (key) onPick(key);
      } : undefined}>
      {scene.paths.map((p) => (
        <path key={p.key} data-key={p.key} d={p.d} fill={p.fill} fillRule="evenodd" stroke={p.stroke}
          style={{
            strokeWidth: len(p.strokeWidth),
            strokeDasharray: p.strokeDasharray?.split(/\s+/).map((n) => len(Number(n))).join(" "),
          }}
          strokeLinejoin="round" strokeLinecap="round"
          pointerEvents={p.fill === "none" ? "none" : undefined} />
      ))}
    </svg>
  );
}

/**
 * Over a preview, when the pipeline failed (a photo that can't be decoded,
 * a run that timed out): what went wrong and a way back to pick another
 * photo. Nothing otherwise.
 */
export function PipelineError({ busy, error }: { busy: boolean; error: string | null }) {
  if (error && !busy) {
    return (
      <div role="alert" className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 rounded-[28px] bg-surface/95 p-8 text-center phone:p-5 short:gap-2 short:p-4">
        <p className="text-xl font-semibold">This photo didn&apos;t work.</p>
        <p className="max-w-sm text-[15px] text-muted">
          {/decod/i.test(error) ? "This browser can't open that file. Try a JPEG or PNG." : error}
        </p>
        <Link href="/" className="flex min-h-12 items-center rounded-full bg-accent px-6 text-[15px] font-medium text-surface">
          Choose another photo
        </Link>
      </div>
    );
  }
  return null;
}

/** A sheet over the screen, closed by its button or by tapping outside. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-6 phone:items-end phone:p-0 short:p-3" onClick={onClose}>
      <div role="dialog" aria-modal aria-label={title} onClick={(e) => e.stopPropagation()}
        className="flex max-h-full w-full max-w-[560px] flex-col gap-5 overflow-y-auto overscroll-contain rounded-[28px] bg-surface p-8 shadow-xl
          phone:max-h-[90dvh] phone:rounded-b-none phone:p-5 phone:pb-8 short:p-5">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-[28px] phone:text-[24px]">{title}</h2>
          <Button variant="primary" size="md" onClick={onClose}>Done</Button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** A message at the top of the screen, with a button to close it. */
export function Toast({ message, onClose }: { message: string; onClose: () => void }) {
  return (
    <div role="alert" className="fixed inset-x-0 top-4 z-50 flex justify-center px-6 phone:px-3 print:hidden">
      <div className="flex max-w-[640px] items-center gap-4 rounded-2xl bg-ink py-2 pl-6 pr-2 text-[15px] text-surface shadow-xl">
        <p>{message}</p>
        <button type="button" onClick={onClose} aria-label="Close"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full hover:bg-surface/10"><Close /></button>
      </div>
    </div>
  );
}
