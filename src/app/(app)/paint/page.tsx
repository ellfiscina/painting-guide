"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { shortPaintNames, watercolourSet, type Paint, type Swatch } from "@/lib/paint";
import { SKETCH_DETAILS, type SketchDetail } from "@/lib/pipeline/drawing";
import { applyRenames, isOpaque, renderLayers, stepColour, swatchNames, type Step } from "@/lib/steps";
import { RecipeEquation } from "@/components/paints";
import { useProjectWithPhoto } from "@/components/project";
import { usePinchZoom } from "@/components/use-pinch-zoom";
import { useWakeLock } from "@/components/use-wake-lock";
import { ArrowLeft, ArrowRight, Check, Close, Fit, IconLink, PencilIcon, PipelineError, Raster, SceneSvg, Screen, Working } from "@/components/ui";

export default function PaintPage() {
  const project = useProjectWithPhoto();
  const router = useRouter();
  const result = project?.pipeline.result ?? null;
  /** What is shown over the steps while a hold button is pressed. */
  const [peek, setPeek] = useState<"photo" | "values" | null>(null);
  const { viewport, content } = usePinchZoom();
  useWakeLock();

  // Starting to paint saves the project on the device; from then on every
  // step is saved, so closing the tab comes back to the same step.
  const fresh = project?.pipeline.fresh;
  const unsaved = project?.saveState.kind === "unsaved";
  const save = project?.save;
  useEffect(() => {
    if (fresh && unsaved) save?.();
  }, [fresh, unsaved, save]);

  const stepNames = project?.stepNames;
  const steps = useMemo(() => {
    if (!result) return [];
    const renamed = applyRenames(result.steps, result.palette, stepNames ?? {});
    return result.steps.map((s) => ({ ...s, name: renamed.get(s.id) ?? s.name }));
  }, [result, stepNames]);
  const current = Math.max(0, Math.min(project?.step ?? 0, steps.length - 1));
  const step = steps[current];
  const scene = useMemo(
    () => {
      if (!result) return null;
      // The pencil drawing shows through instead of a pencil outline round
      // every future block.
      const sc = renderLayers(result.steps, result.layers, current,
        { width: result.width, height: result.height, sketch: result.sketch }, { futureOutlines: false });
      return { ...sc, background: "transparent" };
    },
    [result, current],
  );
  const swatches = useMemo(() => new Map((result?.palette ?? []).map((s) => [s.id, s])), [result]);
  const names = useMemo(() => (result ? swatchNames(result.palette) : new Map<string, string>()), [result]);

  const last = current === steps.length - 1;
  const go = (i: number) => project?.setStep(Math.max(0, Math.min(steps.length - 1, i)));
  const next = () => (last ? router.push("/save") : go(current + 1));

  // Arrow keys step through on a keyboard.
  const keys = useRef({ go, next, current });
  useEffect(() => {
    keys.current = { go, next, current };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === "ArrowRight") keys.current.next();
      if (e.key === "ArrowLeft") keys.current.go(keys.current.current - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!project) return null;
  const set = isOpaque(project.settings.medium) ? project.sets.current : watercolourSet(project.sets.current);

  return (
    <Screen
      bar={<>
        <IconLink href="/palette" label="Close"><Close /></IconLink>
        {step && <StepTitle key={step.id} step={step} onRename={(name) => {
          const colour = result && stepColour(step, result.palette);
          if (colour) project.renameStep(step.id, name, colour);
        }} />}
        <div className="flex-1" />
        {steps.length > 0 && (
          <div className="flex items-center gap-3.5" aria-label={`Step ${current + 1} of ${steps.length}`}>
            <span className="h-1.5 w-[180px] overflow-hidden rounded-full bg-line portrait:w-24 phone:hidden short:w-24">
              <span className="block h-full rounded-full bg-accent transition-[width]" style={{ width: `${((current + 1) / steps.length) * 100}%` }} />
            </span>
            <span className="text-[15px] font-medium tabular-nums text-muted">{current + 1} / {steps.length}</span>
          </div>
        )}
      </>}
      className="flex-col gap-[26px] phone:gap-3 short:flex-row short:gap-3"
    >
      <div className="flex min-h-0 min-w-0 flex-1 gap-6 phone:flex-col phone:gap-2 short:gap-2">
        <StepRail steps={steps} swatches={swatches} current={current} onPick={go} />
        <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden rounded-[20px] border border-line bg-[#FBF8F2] phone:rounded-2xl short:rounded-2xl">
          <div ref={viewport} className="h-full w-full touch-none">
            <div ref={content} className="h-full w-full origin-top-left">
              {result && scene ? (
                <Fit aspect={result.width / result.height}>
                  <Raster width={result.width} height={result.height} buffer={result.drawing}
                    className={step?.kind === "sketch" ? "" : "opacity-40"} />
                  {step?.kind !== "sketch" && <SceneSvg scene={scene} className="absolute inset-0" />}
                  {peek && <Raster width={result.width} height={result.height}
                    buffer={peek === "photo" ? result.original : result.values} className="absolute inset-0" />}
                </Fit>
              ) : null}
            </div>
          </div>
          <Working show={(!result || project.pipeline.busy) && !project.pipeline.error} />
          <PipelineError busy={project.pipeline.busy} error={project.pipeline.error} />
        </div>
      </div>

      {/* What to paint, then the controls: a bar below the picture; on a phone
          on its side, a column beside it. */}
      <div className="flex h-24 shrink-0 items-center gap-6 rounded-[20px] bg-surface px-6
        phone:h-auto phone:flex-col phone:items-stretch phone:gap-2 phone:rounded-2xl phone:p-3
        short:h-auto short:w-[320px] short:flex-col short:items-stretch short:gap-2 short:rounded-2xl short:p-3">
        <div className="flex min-w-0 flex-1 items-center gap-7 overflow-x-auto py-2
          phone:flex-none phone:flex-wrap phone:gap-x-5 phone:gap-y-3 phone:py-1
          short:min-h-0 short:flex-wrap short:content-start short:gap-x-5 short:gap-y-3 short:overflow-y-auto short:py-1">
          {step && <StepColours key={step.id} step={step} swatches={swatches} names={names} paints={set.paints}
            sketchDetail={project.settings.sketch ?? "detailed"} onSketchDetail={(sketch) => project.setSettings({ sketch })} />}
        </div>
        <div className="flex shrink-0 items-center gap-6 phone:gap-3 short:gap-3">
        <HoldButton label="Hold to see the values" on={peek === "values"} onHold={(on) => setPeek(on ? "values" : null)}
          className="phone:px-4 short:px-3">
          <ValuesIcon /><span className="phone:hidden short:hidden">Values</span>
        </HoldButton>
        <HoldButton label="Hold to see the photo" on={peek === "photo"} onHold={(on) => setPeek(on ? "photo" : null)}
          className="phone:flex-1 phone:px-4 short:min-w-0 short:flex-1 short:whitespace-nowrap short:px-3">
          <span className="short:hidden">Hold to see photo</span><span className="hidden short:inline">Photo</span>
        </HoldButton>
        <button type="button" aria-label="Previous step" disabled={current === 0} onClick={() => go(current - 1)}
          className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border border-line bg-surface disabled:opacity-35 phone:h-14 phone:w-14 short:h-14 short:w-14">
          <ArrowLeft />
        </button>
        <button type="button" aria-label={last ? "Finish" : "Next step"} onClick={next} disabled={!steps.length}
          className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-accent text-surface hover:brightness-95 disabled:opacity-35 phone:h-14 phone:w-14 short:h-14 short:w-14">
          {last ? <Check /> : <ArrowRight />}
        </button>
        </div>
      </div>
    </Screen>
  );
}

/** Shows something only while it is pressed (pointer or space bar). */
function HoldButton({ label, on, onHold, className = "", children }: {
  label: string; on: boolean; onHold: (on: boolean) => void; className?: string; children: React.ReactNode;
}) {
  return (
    <button type="button" aria-label={label}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); onHold(true); }}
      onPointerUp={() => onHold(false)} onPointerCancel={() => onHold(false)} onLostPointerCapture={() => onHold(false)}
      onKeyDown={(e) => e.key === " " && onHold(true)} onKeyUp={() => onHold(false)}
      onContextMenu={(e) => e.preventDefault()}
      className={`hold flex min-h-14 shrink-0 touch-none items-center justify-center gap-2 rounded-full border px-7 text-[15px] font-medium transition-colors ${className} ${
        on ? "border-ink bg-ink text-surface" : "border-line bg-surface"}`}>
      {children}
    </button>
  );
}

/** Three value steps, dark to light: the cue for the value study. */
function ValuesIcon() {
  return (
    <span className="flex overflow-hidden rounded-[4px] border border-line" aria-hidden>
      {["#2A2420", "#8E8781", "#FFFFFF"].map((c) => <span key={c} className="h-4 w-2" style={{ background: c }} />)}
    </span>
  );
}

/** The step name; tap to rename it (the sketch keeps its name). */
function StepTitle({ step, onRename }: { step: Step; onRename: (name: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(step.name);
  if (step.kind === "sketch") return <h1 className="truncate text-[28px] phone:text-[22px] short:text-[24px]">{step.name}</h1>;
  if (editing) {
    const done = (save: boolean) => {
      if (save) onRename(draft);
      setEditing(false);
    };
    return (
      <input autoFocus value={draft} aria-label="Step name" maxLength={40}
        onChange={(e) => setDraft(e.target.value)} onBlur={() => done(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter") done(true);
          if (e.key === "Escape") done(false);
        }}
        className="h-12 min-w-0 rounded-xl border-2 border-accent bg-surface px-3 font-heading text-[26px] outline-none phone:text-[20px]" />
    );
  }
  return (
    <button type="button" onClick={() => { setDraft(step.name); setEditing(true); }} aria-label={`${step.name}, rename`}
      className="group flex min-h-12 min-w-0 items-center gap-2.5 rounded-xl">
      <h1 className="truncate text-[28px] phone:text-[22px] short:text-[24px]">{step.name}</h1>
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6"
        className="shrink-0 text-muted opacity-60 group-hover:opacity-100" aria-hidden>
        <path d="M11.5 3.5l3 3L6 15H3v-3z" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

/** What to do in this step: the pencil, "leave white", or each colour's recipe. */
function StepColours({ step, swatches, names, paints, sketchDetail, onSketchDetail }: {
  step: Step; swatches: Map<string, Swatch>; names: Map<string, string>; paints: Paint[];
  sketchDetail: SketchDetail; onSketchDetail: (d: SketchDetail) => void;
}) {
  const paintMap = useMemo(() => new Map(paints.map((p) => [p.id, p])), [paints]);
  const short = useMemo(() => shortPaintNames(paints), [paints]);
  if (step.kind !== "paint") {
    const sketch = step.kind === "sketch";
    return (
      <div className="flex flex-wrap items-center gap-4 phone:gap-3 short:gap-3">
        <span className={`flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full ${
          sketch ? "border border-line bg-background" : "border-2 border-dashed border-muted bg-white"}`}>
          {sketch && <PencilIcon />}
        </span>
        <span className="flex flex-col">
          <span className="text-[17px] font-semibold">{sketch ? "Pencil" : "Leave the paper white"}</span>
          <span className={`text-[14px] text-muted ${sketch ? "phone:hidden short:hidden" : ""}`}>{sketch ? "Light lines." : "Paint around these areas."}</span>
        </span>
        {sketch && (
          <div className="flex shrink-0 rounded-full bg-line/60 p-1 short:w-full" role="radiogroup" aria-label="Sketch detail">
            {SKETCH_DETAILS.map((d) => (
              <button key={d} type="button" role="radio" aria-checked={sketchDetail === d} onClick={() => onSketchDetail(d)}
                className={`min-h-12 flex-1 whitespace-nowrap rounded-full px-4 text-[15px] transition-colors ${
                  sketchDetail === d ? "bg-surface font-semibold shadow-sm" : "text-muted hover:text-ink"}`}>
                {d === "shapes" ? "Big shapes" : "Detailed"}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }
  const colours = step.colourIds.map((id) => swatches.get(id)).filter((c): c is Swatch => !!c);
  const recipe = (sw: Swatch) => (
    <div className="flex flex-col gap-1.5">
      <span className="flex items-center gap-1.5 text-[13px] text-muted">
        {names.get(sw.id)}
        {sw.recipe.quality === "cannot-match" && <span className="font-bold text-accent" title="No close mix with your paints">!</span>}
      </span>
      <RecipeEquation recipe={sw.recipe} paints={paintMap} names={short} size="sm" />
    </div>
  );
  // Two short recipes fit side by side; otherwise show one at a time, picked by its colour.
  const parts = colours.reduce((n, c) => n + c.recipe.parts.reduce((m, p) => m + Math.max(1, p.amount), 0), 0);
  if (colours.length <= 2 && parts <= 12) {
    return colours.map((sw, i) => (
      <div key={sw.id} className="flex shrink-0 items-center gap-7">
        {i > 0 && <span className="h-[52px] w-px bg-line phone:hidden short:hidden" aria-hidden />}
        {recipe(sw)}
      </div>
    ));
  }
  return <PickOne colours={colours} render={recipe} />;
}

/** Colour tabs for a step with many colours, and the picked colour's recipe. */
function PickOne({ colours, render }: { colours: Swatch[]; render: (s: Swatch) => React.ReactNode }) {
  const [picked, setPicked] = useState(0);
  const sw = colours[Math.min(picked, colours.length - 1)];
  return (
    <div className="flex min-w-0 items-center gap-5 phone:flex-wrap phone:gap-2 short:flex-wrap short:gap-2">
      <div className="flex shrink-0 flex-wrap" role="tablist" aria-label="Colours in this step">
        {colours.map((c, i) => (
          <button key={c.id} type="button" role="tab" aria-selected={c === sw} onClick={() => setPicked(i)}
            aria-label={`Colour ${i + 1} of ${colours.length}`}
            className="flex h-12 w-11 items-center justify-center">
            <span className={`block rounded-full border border-ink/10 transition-all ${c === sw ? "h-9 w-9 ring-[3px] ring-accent" : "h-7 w-7"}`}
              style={{ background: c.hex }} />
          </button>
        ))}
      </div>
      <span className="h-[52px] w-px shrink-0 bg-line phone:hidden short:hidden" aria-hidden />
      {sw && render(sw)}
    </div>
  );
}

/** One circle per step: current larger with an accent ring, future ones faded. */
function StepRail({ steps, swatches, current, onPick }: {
  steps: Step[]; swatches: Map<string, Swatch>; current: number; onPick: (i: number) => void;
}) {
  // Keep the current step in view when the rail scrolls.
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    list.current?.querySelector('[aria-current="step"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [current]);
  return (
    <ol ref={list} className="flex w-14 shrink-0 flex-col items-center overflow-y-auto py-3
      phone:w-full phone:flex-row phone:overflow-x-auto phone:overflow-y-hidden phone:py-0 short:py-0" aria-label="Steps">
      {steps.map((s) => {
        const hexes = s.colourIds.map((id) => swatches.get(id)?.hex ?? "transparent");
        const on = s.index === current;
        const background =
          s.kind === "paint"
            ? hexes.length === 1
              ? hexes[0]
              : `conic-gradient(${hexes.map((h, i) => `${h} ${(i / hexes.length) * 360}deg ${((i + 1) / hexes.length) * 360}deg`).join(",")})`
            : "#FFFDF9";
        return (
          <li key={s.id}>
            <button type="button" onClick={() => onPick(s.index)} aria-label={`Step ${s.index + 1}: ${s.name}`}
              aria-current={on ? "step" : undefined} title={s.name}
              className="flex h-[54px] w-14 items-center justify-center phone:w-[52px] short:h-[50px]">
              <span
                className={`flex items-center justify-center rounded-full transition-all ${
                  on ? "h-[52px] w-[52px] border-[3px] border-accent" : "h-10 w-10"} ${s.index > current ? "opacity-45" : ""} ${
                  s.kind === "reserve" ? "outline-2 -outline-offset-4 outline-dashed outline-muted" : on ? "" : "border border-line"}`}
                style={{ background }}
              >
                {s.kind === "sketch" && <PencilIcon size={on ? 28 : 22} />}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
