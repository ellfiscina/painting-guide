"use client";

import { useMemo, useState } from "react";
import type { Paint, Swatch } from "@/lib/paint";
import { MEDIA, renderLayers, type LayerScene, type Medium, type Step } from "@/lib/steps";
import type { PipelineResult } from "@/workers/pipeline.protocol";
import { QualityMark, RecipeDots } from "./palette-panel";

const MEDIUM_LABEL: Record<Medium, string> = {
  acrylic: "Acrylic",
  oil: "Oil",
  gouache: "Gouache",
  watercolour: "Watercolour",
};

/**
 * Steps through the painting order: medium picker, step rail, layered
 * canvas, recipes. Key it by the photo so a new photo starts at the sketch.
 */
export function StepPlayer({ result, medium, onMedium, paints, busy }: {
  result: PipelineResult;
  medium: Medium;
  onMedium: (m: Medium) => void;
  paints: Paint[];
  busy: boolean;
}) {
  const { steps, palette } = result;
  const [index, setIndex] = useState(0);
  const current = Math.min(index, steps.length - 1);

  const scene = useMemo(
    () => renderLayers(steps, result.layers, current, { width: result.width, height: result.height, sketch: result.sketch }),
    [steps, result.layers, result.width, result.height, result.sketch, current],
  );
  const swatches = useMemo(() => new Map(palette.map((s) => [s.id, s])), [palette]);
  const paintMap = useMemo(() => new Map(paints.map((p) => [p.id, p])), [paints]);
  const step = steps[current];

  return (
    <figure className={`flex flex-col gap-4 rounded-2xl bg-surface p-4 shadow-sm transition-opacity ${busy ? "opacity-70" : ""}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <figcaption className="text-sm text-muted">Steps</figcaption>
        <div className="flex rounded-xl border border-line p-1" role="radiogroup" aria-label="Medium">
          {MEDIA.map((m) => (
            <button key={m} type="button" role="radio" aria-checked={medium === m} onClick={() => onMedium(m)}
              className={`min-h-12 rounded-lg px-4 text-sm ${medium === m ? "bg-accent text-surface" : ""}`}>
              {MEDIUM_LABEL[m]}
            </button>
          ))}
        </div>
      </div>

      <div className="flex gap-4">
        <StepRail steps={steps} swatches={swatches} current={current} onPick={setIndex} />
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <Layers scene={scene} />
          <div className="flex items-center gap-3">
            <button type="button" aria-label="Previous step" disabled={current === 0}
              onClick={() => setIndex(Math.max(0, current - 1))}
              className="h-16 w-16 shrink-0 rounded-full border border-line text-2xl disabled:opacity-30">‹</button>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="flex items-baseline gap-2">
                <span className="text-sm tabular-nums text-muted">{current + 1}/{steps.length}</span>
                <h3 className="font-heading text-xl">{step.name}</h3>
              </div>
              <StepBody step={step} swatches={swatches} paints={paintMap} />
            </div>
            <button type="button" aria-label="Next step" disabled={current === steps.length - 1}
              onClick={() => setIndex(Math.min(steps.length - 1, current + 1))}
              className="h-16 w-16 shrink-0 rounded-full bg-accent text-2xl text-surface disabled:opacity-30">›</button>
          </div>
        </div>
      </div>
    </figure>
  );
}

function StepBody({ step, swatches, paints }: {
  step: Step; swatches: Map<string, Swatch>; paints: Map<string, Paint>;
}) {
  if (step.kind === "sketch") return <p className="text-sm text-muted">✎ Draw the big shapes lightly</p>;
  if (step.kind === "reserve") return <p className="text-sm text-muted">◌ Leave the paper white here</p>;
  return (
    <ul className="flex flex-col gap-2">
      {step.colourIds.map((id) => {
        const s = swatches.get(id);
        if (!s) return null;
        return (
          <li key={id} className="flex items-center gap-3">
            <span className="h-8 w-8 shrink-0 rounded-full border border-line" style={{ background: s.hex }} title={s.hex} />
            <RecipeDots recipe={s.recipe} paints={paints} />
            <span className="text-xs text-muted"><QualityMark quality={s.recipe.quality} /></span>
          </li>
        );
      })}
    </ul>
  );
}

/** One circle per step: the sketch as a pencil, reserve as a dashed white circle, paint in its colours. */
function StepRail({ steps, swatches, current, onPick }: {
  steps: Step[]; swatches: Map<string, Swatch>; current: number; onPick: (i: number) => void;
}) {
  return (
    <ol className="flex max-h-[32rem] shrink-0 flex-col items-center gap-1 overflow-y-auto">
      {steps.map((s) => {
        const hexes = s.colourIds.map((id) => swatches.get(id)?.hex ?? "transparent");
        const active = s.index === current;
        const background =
          s.kind === "paint"
            ? hexes.length === 1
              ? hexes[0]
              : `conic-gradient(${hexes.map((h, i) => `${h} ${(i / hexes.length) * 360}deg ${((i + 1) / hexes.length) * 360}deg`).join(",")})`
            : "#FFFFFF";
        return (
          <li key={s.id}>
            <button type="button" onClick={() => onPick(s.index)} aria-label={`Step ${s.index + 1}: ${s.name}`}
              aria-current={active ? "step" : undefined} title={s.name}
              className="flex h-12 w-12 items-center justify-center">
              <span
                className={`flex items-center justify-center rounded-full text-sm transition-all ${
                  active ? "h-11 w-11 ring-3 ring-accent ring-offset-2 ring-offset-surface" : "h-8 w-8"
                } ${s.index > current ? "opacity-50" : ""} ${
                  s.kind === "reserve" ? "border-2 border-dashed border-muted" : "border border-line"}`}
                style={{ background }}
              >
                {s.kind === "sketch" && "✎"}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function Layers({ scene }: { scene: LayerScene }) {
  return (
    <svg viewBox={`0 0 ${scene.width} ${scene.height}`} className="h-auto w-full rounded-lg"
      style={{ background: scene.background }}>
      {scene.paths.map((p) => (
        <path key={p.key} d={p.d} fill={p.fill} fillRule="evenodd" stroke={p.stroke}
          strokeWidth={p.strokeWidth} strokeDasharray={p.strokeDasharray}
          strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}
