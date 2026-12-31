/**
 * The − and + colour buttons change k, the most colours k-means may find, but
 * look-alike colours are then merged (see buildPalette), so the number shown
 * does not always follow k: one photo gave 12 colours at k 12, 11 at k 14 and
 * 15 at k 16. A press keeps stepping k until the count really moves that way,
 * showing the old result meanwhile. When no k gets there, it goes back to
 * where it started and that button stays off for this photo and style.
 */
export type ColourRange = { min: number; max: number; step: number };

/** A press of − (dir −1) or + (dir 1) that is still looking for its k. */
export type ColourStep = { dir: 1 | -1; fromK: number; fromCount: number; reverting: boolean };

export type StepOutcome = { kind: "done" } | { kind: "next"; k: number } | { kind: "revert"; k: number };

/** What to do once the result for k (with this many colours) is in. */
export function afterStep(step: ColourStep, k: number, count: number, range: ColourRange): StepOutcome {
  if (step.reverting) return { kind: "done" };
  if (step.dir > 0 ? count > step.fromCount : count < step.fromCount) return { kind: "done" };
  const next = k + step.dir * range.step;
  if (next >= range.min && next <= range.max) return { kind: "next", k: next };
  return { kind: "revert", k: step.fromK };
}
