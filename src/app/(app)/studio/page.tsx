"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { shortPaintNames, swatchAt, watercolourSet, WATER, type Paint, type Swatch } from "@/lib/paint";
import { BLOCK_STYLES, type BlockStyle } from "@/lib/pipeline/types";
import { highlightLayers, isOpaque, swatchNames } from "@/lib/steps";
import { PaintDot, RecipeDots } from "@/components/paints";
import { PaintsSheet, PaintsChip } from "@/components/paints-sheet";
import { afterStep, type ColourStep } from "@/components/colour-steps";
import { PhotoCrop } from "@/components/photo-crop";
import { PrintPalette } from "@/components/print-palette";
import { useProjectWithPhoto } from "@/components/project";
import { useSavePalette } from "@/components/save-palette";
import { usePinchZoom } from "@/components/use-pinch-zoom";
import { useWakeLock } from "@/components/use-wake-lock";
import { THEME } from "@/components/theme";
import { ArrowLeft, Button, Fit, IconLink, PipelineError, Raster, SceneSvg, Screen, Title, Working } from "@/components/ui";

type View = "photo" | "sketch" | "simplify";
type Grid = 0 | 3 | 4;

const VIEWS: { id: View; label: string }[] = [
  { id: "photo", label: "Photo" },
  { id: "sketch", label: "Sketch" },
  { id: "simplify", label: "Simplify" },
];
const STYLE_LABEL: Record<BlockStyle, string> = { clusters: "Clusters", poster: "Poster", regions: "Regions" };
const HINT: Record<View, string> = {
  photo: "Tap the picture to find a colour",
  sketch: "Draw the main lines first, lightly",
  simplify: "Flat colour shapes, like a first layer",
};
/** The picked colour's outline in the app's plum; other shapes edged in ink. */
const HIGHLIGHT = { accent: THEME.accent, line: THEME.ink };
/** Colours (k) go up and down in steps of this. */
const K_STEP = 2;
const K_MIN = 4;
const K_MAX = 16;
const K_RANGE = { min: K_MIN, max: K_MAX, step: K_STEP };

export default function StudioPage() {
  const project = useProjectWithPhoto();
  const live = project?.pipeline.result ?? null;
  /** A − or + press still looking for a k with fewer or more colours; the old result shows meanwhile. */
  const [step, setStep] = useState<(ColourStep & { ctx: string; held: NonNullable<typeof live> }) | null>(null);
  /** Where − or + found no k that changes the count, per photo, crop and style. */
  const [limits, setLimits] = useState<{ ctx: string; dir: 1 | -1; k: number }[]>([]);
  const result = step?.held ?? live;
  const [view, setView] = useState<View>("simplify");
  const [grid, setGrid] = useState<Grid>(0);
  const [cropping, setCropping] = useState(false);
  const [peek, setPeek] = useState(false);
  const [paintsOpen, setPaintsOpen] = useState(false);
  /** Where the picture was last tapped (fractions of its size), for the marker. */
  const [point, setPoint] = useState<{ x: number; y: number; id: string } | null>(null);
  const { viewport, content } = usePinchZoom();
  /** The picture's box (moves and scales with the zoom), and where the last press started. */
  const pictureBox = useRef<HTMLDivElement>(null);
  const pressAt = useRef<{ x: number; y: number; box: DOMRect | null } | null>(null);
  /** Bumped when a tap on the picture picks a colour, so its row scrolls into view. */
  const [reveal, setReveal] = useState(0);
  const save = useSavePalette();

  // Just opening a photo saves nothing. Once the person works with it (picks a
  // colour, changes a setting or the paints, saves the palette) it goes to
  // My paintings, and later changes save themselves. Reopened projects are
  // already saved. The screen is kept on only from then on as well.
  const [engaged, setEngaged] = useState(false);
  const engage = () => setEngaged(true);
  const fresh = project?.pipeline.fresh;
  const unsaved = project?.saveState.kind === "unsaved";
  const saveProject = project?.save;
  useEffect(() => {
    if (engaged && fresh && unsaved) saveProject?.();
  }, [engaged, fresh, unsaved, saveProject]);
  useWakeLock(engaged || project?.saveState.kind === "saved");

  // The colour count only depends on the photo, its crop and the style.
  const ctx = `${project?.photo?.key}|${JSON.stringify(project?.settings.crop)}|${project?.settings.style ?? "clusters"}`;
  const kNow = project?.settings.k;
  const liveCount = live?.palette.length ?? 0;
  const failed = !!project?.pipeline.error;
  const setK = project?.setSettings;
  useEffect(() => {
    if (!step || !setK || kNow === undefined) return;
    /* eslint-disable react-hooks/set-state-in-effect -- each result decides the next k */
    if (step.ctx !== ctx || failed) { setStep(null); return; }
    if (!fresh || (!step.reverting && kNow === step.fromK)) return;
    const out = afterStep(step, kNow, liveCount, K_RANGE);
    if (out.kind === "done") setStep(null);
    else if (out.kind === "next") setK({ k: out.k });
    else {
      setLimits((l) => [...l, { ctx: step.ctx, dir: step.dir, k: step.fromK }]);
      setStep({ ...step, reverting: true });
      setK({ k: out.k });
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [step, ctx, failed, fresh, kNow, liveCount, setK]);

  const medium = project?.settings.medium ?? "acrylic";
  const current = project?.sets.current;
  // Recipes for watercolour use water in place of white (the worker does the same).
  const set = useMemo(() => (current ? (isOpaque(medium) ? current : watercolourSet(current)) : null), [current, medium]);
  const paints = useMemo(() => new Map((set?.paints ?? []).map((p) => [p.id, p])), [set]);
  const short = useMemo(() => shortPaintNames(set?.paints ?? []), [set]);
  const names = useMemo(() => (result ? swatchNames(result.palette) : new Map<string, string>()), [result]);
  const palette = useMemo(() => result?.palette ?? [], [result]);
  const byArea = useMemo(() => palette.slice().sort((a, b) => b.count - a.count || a.id.localeCompare(b.id)), [palette]);
  const total = palette.reduce((n, s) => n + s.count, 0) || 1;
  const blocks = useMemo(() => (result ? new Uint8ClampedArray(result.blocks) : null), [result]);

  const selectedId = project?.selected && palette.some((s) => s.id === project.selected) ? project.selected : null;
  const highlight = useMemo(
    () => (result && selectedId && view === "simplify"
      ? highlightLayers(result.layers, selectedId, { width: result.width, height: result.height }, HIGHLIGHT)
      : null),
    [result, selectedId, view],
  );

  if (!project) return null;
  const { settings, pipeline } = project;
  const setSettings: typeof project.setSettings = (patch) => { engage(); project.setSettings(patch); };
  const working = pipeline.busy || !pipeline.fresh || step !== null;
  const k = settings.k;
  const limited = (dir: 1 | -1) => limits.some((l) => l.ctx === ctx && l.dir === dir && (dir > 0 ? k >= l.k : k <= l.k));
  const press = (dir: 1 | -1) => {
    if (!live || working) return;
    engage();
    setStep({ dir, fromK: k, fromCount: live.palette.length, reverting: false, ctx, held: live });
    project.setSettings({ k: k + dir * K_STEP });
  };

  // The zoom captures the pointer, so clicks land on the viewport: find the
  // point in the picture from its box. A press that moved was a pan, not a tap.
  // The box is read when the press starts: a double-tap zooms on the second
  // tap's release, and the click after it must still mean the same spot.
  const pick = (e: React.MouseEvent<HTMLDivElement>) => {
    const from = pressAt.current;
    const r = from?.box ?? pictureBox.current?.getBoundingClientRect();
    if (!result || !blocks || !r || e.detail > 2) return;
    if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) > 8) return;
    const x = ((from?.x ?? e.clientX) - r.left) / r.width;
    const y = ((from?.y ?? e.clientY) - r.top) / r.height;
    const id = swatchAt(blocks, result.width, result.height, x, y, palette);
    if (!id) return;
    engage();
    project.select(id);
    setPoint({ x, y, id });
    setReveal((n) => n + 1);
  };
  const choose = (id: string) => {
    engage();
    project.select(id === selectedId ? null : id);
    setPoint(null);
  };

  let picture: ReactNode = null;
  if (result) {
    const raster = (buffer: ArrayBuffer) => <Raster width={result.width} height={result.height} buffer={buffer} />;
    if (peek) picture = raster(result.original);
    else if (view === "photo") picture = raster(result.original);
    else if (view === "sketch") picture = raster(result.drawing);
    else picture = highlight ? <SceneSvg scene={highlight} /> : raster(result.blocks);
  }
  const marker = point && point.id === selectedId ? point : null;

  return (
    <>
      <div className="print:hidden">
        <Screen
          bar={<>
            <IconLink href="/" label="My paintings"><ArrowLeft /></IconLink>
            <Title>{project.name}</Title>
            <div className="flex-1" />
            <PaintsChip set={project.sets.current} watercolour={!isOpaque(medium)} onClick={() => { engage(); setPaintsOpen(true); }} />
            <Button size="md" onClick={() => { engage(); save.save(); }} disabled={!save.ready} className="phone:hidden">Save palette</Button>
          </>}
          className="gap-5 portrait:flex-col phone:gap-4 short:gap-3"
          phoneScroll
        >
          <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 rounded-[24px] border border-line bg-surface p-3.5
            phone:h-[64dvh] phone:flex-none phone:rounded-[20px] phone:p-2.5 short:gap-2 short:rounded-[20px] short:p-2.5">
            <div role="tablist" aria-label="View" className="grid shrink-0 grid-cols-3 rounded-full bg-tray p-1 sm:self-start">
              {VIEWS.map((v) => (
                <button key={v.id} type="button" role="tab" aria-selected={view === v.id}
                  onClick={() => { setView(v.id); setCropping(false); }}
                  className={`min-h-12 rounded-full px-5 text-[16px] transition-colors phone:px-1 phone:text-[15px] short:px-3 short:text-[15px] ${
                    view === v.id ? "bg-surface font-semibold shadow-sm" : "text-muted hover:text-ink"}`}>
                  {v.label}
                </button>
              ))}
            </div>

            <div className="flex min-h-12 shrink-0 flex-wrap items-center gap-x-3 gap-y-2">
              {view === "photo" && (
                <Segmented label="Crop" value={cropping ? "on" : "off"}
                  options={[{ value: "off", label: "Whole photo" }, { value: "on", label: "Crop" }]}
                  onChange={(v) => setCropping(v === "on")} />
              )}
              {view === "sketch" && (
                <Segmented label="Grid" value={grid}
                  options={[{ value: 0, label: "No grid" }, { value: 3, label: "3×3" }, { value: 4, label: "4×4" }]}
                  onChange={setGrid} />
              )}
              {view === "simplify" && (
                <Segmented label="Style" value={settings.style ?? "clusters"}
                  options={BLOCK_STYLES.map((st) => ({ value: st, label: STYLE_LABEL[st] }))}
                  onChange={(style: BlockStyle) => setSettings({ style })} />
              )}
              <p className="ml-auto text-right text-[14px] text-muted phone:hidden short:hidden">{HINT[view]}</p>
            </div>

            <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl bg-background">
              <div ref={viewport} className="h-full w-full cursor-crosshair touch-none" onClick={pick}
                onPointerDown={(e) => { pressAt.current = { x: e.clientX, y: e.clientY, box: pictureBox.current?.getBoundingClientRect() ?? null }; }}>
                <div ref={content} className="h-full w-full origin-top-left">
                  {result && (
                    <Fit aspect={result.width / result.height}>
                      <div ref={pictureBox} className="absolute inset-0">
                        {picture}
                        {view === "sketch" && !peek && grid > 0 && <GridLines n={grid} />}
                        {marker && (
                          <span aria-hidden className="pointer-events-none absolute h-7 w-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-[2.5px] border-surface shadow-[0_0_0_1.5px_var(--color-ink),inset_0_0_0_1.5px_var(--color-ink)]"
                            style={{ left: `${marker.x * 100}%`, top: `${marker.y * 100}%`, scale: "calc(1 / var(--zoom, 1))" }} />
                        )}
                      </div>
                    </Fit>
                  )}
                </div>
              </div>
              {cropping && view === "photo" && (
                <div className="absolute inset-0 z-10 bg-background p-3">
                  <PhotoCrop url={project.photoUrl} crop={settings.crop} editable onCrop={(crop) => setSettings({ crop })} />
                </div>
              )}
              {!cropping && result && (
                <HoldButton on={peek} onHold={setPeek} />
              )}
              <Working show={(!result || working) && !pipeline.error} />
              <PipelineError busy={pipeline.busy} error={pipeline.error} />
            </div>
          </section>

          <aside aria-label="Colours" className="flex w-[380px] shrink-0 flex-col overflow-hidden rounded-[24px] border border-line bg-surface
            portrait:h-[42%] portrait:w-full phone:h-auto phone:overflow-visible phone:rounded-[20px] short:w-[300px] short:rounded-[20px]">
            <div className="flex shrink-0 items-center gap-2 px-5 pb-2 pt-4 short:px-3 short:pt-2">
              <h2 className="text-[22px]">Colours</h2>
              <span className="text-[14px] text-muted">{palette.length || ""}</span>
              <div className="ml-auto flex items-center gap-1">
                <RoundButton label="Fewer colours" disabled={k <= K_MIN || limited(-1) || working} onClick={() => press(-1)}>−</RoundButton>
                <RoundButton label="More colours" disabled={k >= K_MAX || limited(1) || working} onClick={() => press(1)}>+</RoundButton>
              </div>
            </div>
            <ul className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-2.5 pb-3 phone:overflow-visible">
              {byArea.map((s) => (
                <ColourRow key={s.id} swatch={s} name={names.get(s.id) ?? ""} share={s.count / total}
                  open={s.id === selectedId} reveal={s.id === selectedId ? reveal : 0} onToggle={() => choose(s.id)} paints={paints} short={short} />
              ))}
              {!result && <li className="px-3 py-6 text-[15px] text-muted">Finding the colours…</li>}
            </ul>
            <div className="hidden shrink-0 px-4 pb-4 phone:block">
              <Button className="w-full" onClick={() => { engage(); save.save(); }} disabled={!save.ready}>Save palette</Button>
            </div>
          </aside>
        </Screen>
      </div>
      {paintsOpen && (
        <PaintsSheet sets={project.sets} watercolour={!isOpaque(medium)}
          onWatercolour={(on) => setSettings({ medium: on ? "watercolour" : "acrylic" })}
          onClose={() => setPaintsOpen(false)} />
      )}
      {result && set && (
        <PrintPalette palette={palette} names={names} paints={paints} short={short} setName={set.name}
          allPaints={set.paints} medium={medium}
          image={<Raster width={result.width} height={result.height} buffer={result.blocks} className="rounded-lg" />}
          aspect={result.width / result.height} />
      )}
    </>
  );
}

/** A row of options, one picked: a pill per option, the picked one filled. */
function Segmented<T extends string | number>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex shrink-0 rounded-full border border-line p-[3px]">
      {options.map((o) => (
        <button key={String(o.value)} type="button" role="radio" aria-checked={o.value === value} onClick={() => onChange(o.value)}
          className={`min-h-12 whitespace-nowrap rounded-full px-4 text-[15px] font-medium transition-colors phone:px-3 ${
            o.value === value ? "bg-accent text-surface" : "hover:bg-tray"}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Thirds or quarters across and down, for copying proportions onto the paper. */
function GridLines({ n }: { n: number }) {
  const at = Array.from({ length: n - 1 }, (_, i) => `${((i + 1) / n) * 100}%`);
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0">
      {at.map((p) => <span key={`v${p}`} className="absolute inset-y-0 w-[1.5px] -translate-x-1/2 bg-accent/80" style={{ left: p }} />)}
      {at.map((p) => <span key={`h${p}`} className="absolute inset-x-0 h-[1.5px] -translate-y-1/2 bg-accent/80" style={{ top: p }} />)}
    </span>
  );
}

/** Shows the photo only while pressed (pointer or space bar). */
function HoldButton({ on, onHold }: { on: boolean; onHold: (on: boolean) => void }) {
  return (
    <button type="button" aria-label="Hold to see the photo"
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); onHold(true); }}
      onPointerUp={() => onHold(false)} onPointerCancel={() => onHold(false)} onLostPointerCapture={() => onHold(false)}
      onKeyDown={(e) => e.key === " " && onHold(true)} onKeyUp={() => onHold(false)}
      onContextMenu={(e) => e.preventDefault()}
      className={`hold absolute bottom-3 right-3 flex min-h-12 touch-none items-center gap-2 rounded-full border px-5 text-[15px] font-medium shadow-md transition-colors ${
        on ? "border-ink bg-ink text-surface" : "border-line bg-surface"}`}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
        <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" />
      </svg>
      <span className="phone:hidden short:hidden">Hold for photo</span><span className="hidden phone:inline short:inline">Photo</span>
    </button>
  );
}

function RoundButton({ label, disabled, onClick, children }: { label: string; disabled: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} disabled={disabled} onClick={onClick}
      className="flex h-12 w-12 items-center justify-center rounded-full border border-line text-[22px] leading-none transition-colors hover:border-accent disabled:opacity-35">
      {children}
    </button>
  );
}

const QUALITY: Record<Swatch["recipe"]["quality"], string> = {
  good: "Good match",
  close: "Close match",
  "cannot-match": "Closest mix. Your paints can't quite reach this colour.",
};

/** One colour: its swatch, name, recipe dots and share; open, the photo next to the mix and the recipe paint by paint. */
function ColourRow({ swatch: s, name, share, open, reveal, onToggle, paints, short }: {
  swatch: Swatch; name: string; share: number; open: boolean; reveal: number; onToggle: () => void;
  paints: Map<string, Paint>; short: Map<string, string>;
}) {
  // A tap on the picture opens this row: bring it into view, recipe and all.
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (reveal > 0) row.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [reveal]);
  const pct = share < 0.01 ? "<1%" : `${Math.round(share * 100)}%`;
  return (
    <li ref={row} className={`scroll-my-2 rounded-2xl transition-colors ${open ? "bg-accent-soft" : ""}`}>
      <button type="button" onClick={onToggle} aria-expanded={open}
        className="flex min-h-[60px] w-full items-center gap-3 rounded-2xl px-2.5 py-2 text-left hover:bg-tray/60">
        <span className="h-11 w-11 shrink-0 rounded-full border border-ink/10" style={{ background: s.hex }} />
        <span className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="truncate text-[16px] font-semibold">{name}</span>
          <RecipeDots recipe={s.recipe} paints={paints} />
        </span>
        <span className="w-10 shrink-0 text-right text-[14px] tabular-nums text-muted">{pct}</span>
      </button>
      {open && (
        <div className="flex flex-col gap-3.5 px-3.5 pb-4 pt-1">
          <div className="flex gap-2.5">
            <Sample hex={s.hex} label="In the photo" />
            <Sample hex={s.recipe.resultHex} label={`Your mix · ${QUALITY[s.recipe.quality].split(".")[0].toLowerCase()}`} />
          </div>
          <ul className="flex flex-col gap-2" aria-label={`Recipe for ${name}`}>
            {s.recipe.parts.map((part) => {
              const p = paints.get(part.paintId) ?? (part.paintId === WATER.id ? WATER : undefined);
              return (
                <li key={part.paintId} className="flex items-center gap-2.5">
                  <PaintDot hex={p?.hex} size={20} water={part.paintId === WATER.id} />
                  <span className="w-12 shrink-0 text-[15px] font-semibold tabular-nums">{part.amount < 1 ? "touch" : `${part.amount} ×`}</span>
                  <span className="min-w-0 flex-1 text-[15px]">{p?.name ?? short.get(part.paintId) ?? part.paintId}</span>
                  {p?.pigment && (
                    <span className="shrink-0 rounded-lg bg-surface px-2 py-0.5 text-[12px] font-semibold tracking-wide text-muted" title="Pigment code: look for it on the tube">
                      {p.pigment}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          {s.recipe.quality === "cannot-match" && <p className="text-[14px] text-muted">{QUALITY["cannot-match"]}</p>}
        </div>
      )}
    </li>
  );
}

function Sample({ hex, label }: { hex: string; label: string }) {
  return (
    <span className="flex flex-1 flex-col gap-1.5">
      <span className="h-16 rounded-xl border border-ink/10" style={{ background: hex || "transparent" }} />
      <span className="text-[13px] text-muted">{label}</span>
    </span>
  );
}
