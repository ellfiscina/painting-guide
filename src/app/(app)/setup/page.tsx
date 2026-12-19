"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { BUILT_IN_SETS, shortPaintNames, type PaintSet } from "@/lib/paint";
import { clampCrop, isFullCrop, FULL_CROP, type Crop } from "@/lib/pipeline/size";
import { BLOCK_STYLES, type BlockStyle } from "@/lib/pipeline/types";
import { MEDIA, type Medium } from "@/lib/steps";
import { PaintEditor, PaintStack } from "@/components/paints";
import { useProjectWithPhoto } from "@/components/project";
import { ArrowLeft, ArrowRight, Fit, IconLink, PipelineError, Raster, Screen, Sheet, Title, Working } from "@/components/ui";

const MEDIUM: Record<Medium, { label: string; dot: string }> = {
  acrylic: { label: "Acrylic", dot: "#C4553A" },
  watercolour: { label: "Watercolour", dot: "#6A9FC8" },
  oil: { label: "Oil", dot: "#8A5A2B" },
  gouache: { label: "Gouache", dot: "#E0A93A" },
};
// Chips in the Figma order: two rows of two.
const MEDIUM_ORDER: Medium[] = ["acrylic", "watercolour", "oil", "gouache"];

export default function SetupPage() {
  const project = useProjectWithPhoto();
  const [view, setView] = useState<"photo" | "blocks">("blocks");
  const [paintsOpen, setPaintsOpen] = useState(false);
  if (!project) return null;
  const { settings, setSettings, pipeline, photoUrl, sets } = project;
  const result = pipeline.result;
  const working = pipeline.busy || !pipeline.fresh;

  return (
    <Screen
      bar={<><IconLink href="/" label="Back"><ArrowLeft /></IconLink><Title>Set up</Title></>}
      className="gap-10 portrait:flex-col portrait:gap-6 short:gap-6"
      phoneScroll
    >
      <section className="relative flex min-h-0 min-w-0 flex-1 flex-col items-center gap-5 rounded-[28px] bg-surface p-[30px] pb-6
        phone:h-[52dvh] phone:flex-none phone:gap-3 phone:rounded-[22px] phone:p-3 short:gap-2 short:rounded-[22px] short:p-3">
        <div className="relative min-h-0 w-full flex-1">
          {view === "photo" || !result ? (
            <PhotoCrop url={photoUrl} crop={settings.crop} editable={view === "photo"}
              onCrop={(crop) => setSettings({ crop })} />
          ) : (
            <Fit aspect={result.width / result.height}>
              <Raster width={result.width} height={result.height} buffer={result.blocks}
                className={`rounded-2xl transition-opacity ${working ? "opacity-80" : ""}`} />
              <Working show={working && !pipeline.error} />
            </Fit>
          )}
          {view === "blocks" && !result && !pipeline.error && <Working show />}
        </div>
        <div className="flex shrink-0 rounded-full bg-ink/85 p-[5px] short:p-1" role="radiogroup" aria-label="Preview">
          {(["photo", "blocks"] as const).map((v) => (
            <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)}
              className={`min-h-12 min-w-24 rounded-full px-5 text-[15px] font-medium transition-colors ${
                view === v ? "bg-surface text-ink" : "text-surface"}`}>
              {v === "photo" ? "Photo" : "Blocks"}
            </button>
          ))}
        </div>
        <PipelineError busy={pipeline.busy} error={pipeline.error} />
      </section>

      <aside className="flex w-[354px] shrink-0 flex-col gap-5 overflow-y-auto pt-2 portrait:w-full portrait:flex-none
        phone:gap-6 phone:overflow-visible phone:pt-0 short:w-[320px] short:gap-5 short:pt-0">
        <Section label="Medium">
          <div className="grid grid-cols-2 gap-3 sm:portrait:grid-cols-4" role="radiogroup" aria-label="Medium">
            {MEDIUM_ORDER.filter((m) => MEDIA.includes(m)).map((m) => {
              const on = settings.medium === m;
              return (
                <button key={m} type="button" role="radio" aria-checked={on} onClick={() => setSettings({ medium: m })}
                  className={`flex min-h-14 items-center gap-2.5 rounded-2xl border-2 px-[17px] text-[17px] transition-colors phone:px-3.5 short:min-h-12 ${
                    on ? "border-accent bg-accent-soft font-semibold" : "border-line bg-surface text-muted hover:border-accent/50"}`}>
                  <span className="h-3.5 w-3.5 shrink-0 rounded-full" style={{ background: MEDIUM[m].dot }} />
                  {MEDIUM[m].label}
                </button>
              );
            })}
          </div>
        </Section>

        <Section label="Style">
          <div className="grid grid-cols-3 gap-2 rounded-2xl bg-line/60 p-1" role="radiogroup" aria-label="Block style">
            {BLOCK_STYLES.map((st) => {
              const on = (settings.style ?? "clusters") === st;
              return (
                <button key={st} type="button" role="radio" aria-checked={on} onClick={() => setSettings({ style: st })}
                  className={`min-h-12 rounded-xl text-[16px] transition-colors ${
                    on ? "bg-surface font-semibold shadow-sm" : "text-muted hover:text-ink"}`}>
                  {STYLE[st].label}
                </button>
              );
            })}
          </div>
          <p className="-mt-2 text-center text-[14px] text-muted">{STYLE[settings.style ?? "clusters"].hint}</p>
        </Section>

        <Section label="Detail">
          <input type="range" min={4} max={16} step={1} value={settings.k} aria-label="Detail"
            onChange={(e) => setSettings({ k: Number(e.target.value) })}
            className="app-slider" style={{ "--fill": `${((settings.k - 4) / 12) * 100}%` } as React.CSSProperties} />
          <div className="flex justify-between text-[13px] text-muted">
            <span className="flex items-center gap-1"><Squares n={3} />Simple</span>
            <span className="flex items-center gap-1"><Squares n={6} />Detailed</span>
          </div>
        </Section>

        <Section label="Your paints" extra={
          <button type="button" onClick={() => setPaintsOpen(true)} className="-my-3 min-h-12 px-1 text-[15px] font-semibold text-accent">Change</button>
        }>
          <button type="button" onClick={() => setPaintsOpen(true)}
            className="flex min-h-[71px] items-center gap-3.5 rounded-2xl border-2 border-line bg-surface px-5 text-left hover:border-accent/50">
            <PaintStack paints={sets.current.paints} />
            <SetText set={sets.current} />
          </button>
        </Section>

        <div className="flex-1" />
        <Link href="/palette"
          className="flex min-h-14 shrink-0 items-center justify-center gap-2 rounded-full bg-accent text-[17px] font-medium text-surface shadow-ink/20 hover:brightness-95
            phone:sticky phone:bottom-4 phone:shadow-lg short:sticky short:bottom-0 short:shadow-lg">
          Make my palette <ArrowRight />
        </Link>
      </aside>

      {paintsOpen && (
        <Sheet title="Your paints" onClose={() => setPaintsOpen(false)}>
          <div className="flex flex-col gap-3" role="radiogroup" aria-label="Paint set">
            {[...BUILT_IN_SETS, sets.custom, ...(sets.saved ? [sets.saved] : [])].map((s) => {
              const on = sets.currentId === s.id;
              return (
                <button key={s.id} type="button" role="radio" aria-checked={on} onClick={() => sets.choose(s.id)}
                  className={`flex min-h-[71px] items-center gap-3.5 rounded-2xl border-2 px-5 text-left ${
                    on ? "border-accent bg-accent-soft" : "border-line"}`}>
                  <PaintStack paints={s.paints.slice(0, 8)} />
                  <SetText set={s} />
                </button>
              );
            })}
          </div>
          {sets.currentId === sets.custom.id && <PaintEditor set={sets.custom} edit={sets.editCustom} />}
        </Sheet>
      )}
    </Screen>
  );
}

const STYLE: Record<BlockStyle, { label: string; hint: string }> = {
  clusters: { label: "Clusters", hint: "Soft, rounded shapes" },
  poster: { label: "Poster", hint: "Finer detail, crisp edges" },
  regions: { label: "Regions", hint: "Shapes follow the edges" },
};

function Section({ label, extra, children }: { label: string; extra?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3.5">
      <div className="flex items-center justify-between">
        <h2 className="text-[13px] font-medium uppercase tracking-[0.08em] text-muted" style={{ fontFamily: "var(--font-sans)" }}>{label}</h2>
        {extra}
      </div>
      {children}
    </section>
  );
}

/** A row of small colour squares: the "simple" and "detailed" cue. */
function Squares({ n }: { n: number }) {
  const tones = ["#A3B8CC", "#EBCBA0", "#4E6B44", "#7F93A6", "#A8A350", "#2B3A27"];
  return (
    <span className="mr-1 flex gap-[3px]" aria-hidden>
      {tones.slice(0, n).map((t) => <span key={t} className="h-2.5 w-2.5 rounded-[2px]" style={{ background: t }} />)}
    </span>
  );
}

function SetText({ set }: { set: PaintSet }) {
  const short = shortPaintNames(set.paints);
  const names = set.paints.map((p) => short.get(p.id) ?? p.name);
  const list = names.slice(0, 6).join(", ") + (names.length > 6 ? ` +${names.length - 6}` : "");
  return (
    <span className="flex min-w-0 flex-col">
      <span className="truncate text-[17px] font-semibold">{set.name}</span>
      <span className="truncate text-[13px] text-muted">{list ? list[0].toUpperCase() + list.slice(1) : "No paints yet"}</span>
    </span>
  );
}

type Corner = "tl" | "tr" | "bl" | "br" | "move";

/**
 * The whole photo with the crop marked by four corners. Dragging a corner
 * resizes the crop, dragging inside moves it; the pipeline sees the new crop
 * when the finger lifts.
 */
function PhotoCrop({ url, crop, editable, onCrop }: {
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
              boxShadow: isFullCrop(c) ? undefined : "0 0 0 9999px rgb(42 36 32 / 0.55)",
            }}>
            {editable && (["tl", "tr", "bl", "br"] as const).map((k) => (
              <div key={k} onPointerDown={down} data-corner={k} aria-hidden
                className={`absolute h-14 w-14 touch-none ${k[0] === "t" ? "top-0" : "bottom-0"} ${k[1] === "l" ? "left-0" : "right-0"} ${
                  k === "tl" || k === "br" ? "cursor-nwse-resize" : "cursor-nesw-resize"}`}>
                <svg viewBox="0 0 34 34" className="absolute h-[34px] w-[34px]"
                  style={{ [k[0] === "t" ? "top" : "bottom"]: 10, [k[1] === "l" ? "left" : "right"]: 10, transform: `scale(${k[1] === "l" ? 1 : -1}, ${k[0] === "t" ? 1 : -1})` }}>
                  <path d="M2 32V2h30" fill="none" stroke="#FFFDF9" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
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
