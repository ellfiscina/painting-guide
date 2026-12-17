import type { Oklab } from "@/lib/pipeline/types";
import type { Swatch } from "@/lib/paint/palette";
import type { Step } from "./buildSteps";

/** A name the user gave a step, with the colour it was given to. */
export type StepRename = { name: string; colour: Oklab };

/** How far (OKLab) a rebuilt step's colour may be from a renamed one to keep its name. */
export const CARRY_DISTANCE = 0.06;

/** The colour a step is known by: its first (biggest) palette colour. */
export function stepColour(step: Step, palette: Swatch[]): Oklab | null {
  const s = palette.find((p) => p.id === step.colourIds[0]);
  return s ? s.oklab : null;
}

/**
 * The user's step names for the current steps. A rename stays on its step
 * while the step's id is unchanged. When steps are rebuilt (new detail,
 * crop or paints), each rename moves to the unnamed paint step whose colour
 * is nearest the renamed one, if within CARRY_DISTANCE.
 */
export function applyRenames(
  steps: Step[],
  palette: Swatch[],
  renames: Record<string, StepRename>,
): Map<string, string> {
  const out = new Map<string, string>();
  const left: StepRename[] = [];
  for (const [id, r] of Object.entries(renames)) {
    if (steps.some((s) => s.id === id)) out.set(id, r.name);
    else left.push(r);
  }
  for (const r of left) {
    let best: { id: string; d: number } | null = null;
    for (const s of steps) {
      if (s.kind !== "paint" || out.has(s.id)) continue;
      const c = stepColour(s, palette);
      if (!c) continue;
      const d = Math.hypot(c.l - r.colour.l, c.a - r.colour.a, c.b - r.colour.b);
      if (d <= CARRY_DISTANCE && (!best || d < best.d)) best = { id: s.id, d };
    }
    if (best) out.set(best.id, r.name);
  }
  return out;
}

/** Where the user was in the steps, recorded so it can be found again after the steps are rebuilt. */
export type StepMark = { index: number; kind: Step["kind"]; colour: Oklab | null; count: number };

export function stepMark(steps: Step[], palette: Swatch[], index: number): StepMark | null {
  const step = steps[index];
  if (!step) return null;
  return { index, kind: step.kind, colour: stepColour(step, palette), count: steps.length };
}

/**
 * The step to show for a recorded place. When the steps are unchanged it is
 * the same index. When they were rebuilt (a newer version of the app, other
 * paints), it is the step of the same kind and nearest colour, so the user
 * comes back to the colour they were painting rather than a different one;
 * failing that, the same index, kept within the list.
 */
export function relocateStep(steps: Step[], palette: Swatch[], mark: StepMark): number {
  if (steps.length === 0) return 0;
  const clamp = Math.max(0, Math.min(mark.index, steps.length - 1));
  const dist = (s: Step) => {
    const c = stepColour(s, palette);
    if (!c || !mark.colour) return c === mark.colour ? 0 : Infinity;
    return Math.hypot(c.l - mark.colour.l, c.a - mark.colour.a, c.b - mark.colour.b);
  };
  const here = steps[clamp];
  if (steps.length === mark.count && here.kind === mark.kind && dist(here) <= CARRY_DISTANCE) return clamp;
  let best: { index: number; d: number } | null = null;
  for (const s of steps) {
    if (s.kind !== mark.kind) continue;
    const d = dist(s);
    if (d <= CARRY_DISTANCE && (!best || d < best.d || (d === best.d && Math.abs(s.index - clamp) < Math.abs(best.index - clamp)))) {
      best = { index: s.index, d };
    }
  }
  return best ? best.index : clamp;
}
