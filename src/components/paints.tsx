"use client";

// Paint set state and paint/recipe widgets shared by the app and /lab.
import { useEffect, useMemo, useState } from "react";
import {
  BUILT_IN_SETS,
  STARTER_SET,
  addPaint,
  createCustomSet,
  paintSetKey,
  parsePaintSet,
  removePaint,
  renamePaint,
  setPaintColour,
  type Paint,
  type PaintSet,
  type Recipe,
  WATER,
} from "@/lib/paint";

const CUSTOM_KEY = "paint-guide:custom-set";

export type PaintSets = {
  current: PaintSet;
  currentId: string;
  choose: (id: string) => void;
  custom: PaintSet;
  editCustom: (update: (set: PaintSet) => PaintSet) => void;
  /** The paints a saved project was made with, when they match no set here any more. */
  saved: PaintSet | null;
  /** Picks the set a saved project used; keeps a copy when none matches. */
  restore: (set: PaintSet) => void;
  /** Drops a saved project's set (a new photo starts with the starter set). */
  forget: () => void;
};

/** Id of a saved project's own copy of its paints. */
export const SAVED_SET_ID = "saved";

/** Built-in sets plus one custom set, kept in localStorage. */
export function usePaintSets(): PaintSets {
  const [currentId, choose] = useState(STARTER_SET.id);
  const [custom, setCustom] = useState<PaintSet>(() => createCustomSet(STARTER_SET));
  const [saved, setSaved] = useState<PaintSet | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(CUSTOM_KEY);
      const parsed = saved ? parsePaintSet(JSON.parse(saved)) : null;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once after hydration
      if (parsed) setCustom({ ...parsed, id: "custom" });
    } catch {
      // Private mode or bad data: keep the default.
    }
  }, []);

  const editCustom = (update: (set: PaintSet) => PaintSet) =>
    setCustom((s) => {
      const next = update(s);
      try {
        localStorage.setItem(CUSTOM_KEY, JSON.stringify(next));
      } catch {
        // Not saved; still usable this session.
      }
      return next;
    });

  const restore = (set: PaintSet) => {
    const key = paintSetKey(set);
    const same = [...BUILT_IN_SETS, custom].find((s) => s.id === set.id && paintSetKey(s) === key);
    setSaved(same ? null : { ...set, id: SAVED_SET_ID, name: "This painting's paints" });
    choose(same ? same.id : SAVED_SET_ID);
  };
  const forget = () => {
    setSaved(null);
    choose((id) => (id === SAVED_SET_ID ? STARTER_SET.id : id));
  };

  const current = useMemo(
    () =>
      currentId === SAVED_SET_ID && saved
        ? saved
        : currentId === custom.id
          ? custom
          : BUILT_IN_SETS.find((s) => s.id === currentId) ?? STARTER_SET,
    [currentId, custom, saved],
  );
  return { current, currentId, choose, custom, editCustom, saved, restore, forget };
}

/** One dot per part, in the paint's colour; a touch is a small dot. */
export function RecipeDots({ recipe, paints }: { recipe: Recipe; paints: Map<string, Paint> }) {
  if (recipe.parts.length === 0) return <span className="text-xs text-muted">No paints</span>;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {recipe.parts.map((part, i) => {
        const p = paints.get(part.paintId) ?? (part.paintId === WATER.id ? WATER : undefined);
        const label = `${part.amount < 1 ? "a touch of" : part.amount} ${p?.name ?? part.paintId}`;
        return (
          <span key={part.paintId} className="flex items-center gap-0.5" title={label} aria-label={label}>
            {i > 0 && <span className="mr-1 text-xs text-muted">+</span>}
            {part.amount < 1 ? (
              <Dot hex={p?.hex} small water={p === WATER} />
            ) : (
              Array.from({ length: part.amount }, (_, k) => <Dot key={k} hex={p?.hex} water={p === WATER} />)
            )}
          </span>
        );
      })}
    </div>
  );
}

/** A paint dot; water is a white dot with a dashed blue rim. */
export function Dot({ hex, small, water }: { hex?: string; small?: boolean; water?: boolean }) {
  return (
    <span className={`inline-block rounded-full border ${water ? "border-dashed border-sky-500" : "border-ink/20"} ${small ? "h-2 w-2" : "h-4 w-4"}`}
      style={{ background: hex ?? "transparent" }} />
  );
}

export function QualityMark({ quality }: { quality: Recipe["quality"] }) {
  if (quality === "good") return <span className="text-ink" aria-label="good match">●</span>;
  if (quality === "close") return <span className="text-muted" aria-label="close match">◐</span>;
  return <span className="text-accent" aria-label="cannot match">⚠</span>;
}

export function PaintLegend({ paints }: { paints: Paint[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-2 text-xs">
      {paints.map((p) => (
        <li key={p.id} className="flex items-center gap-1.5">
          <Dot hex={p.hex} />
          {p.name}
        </li>
      ))}
    </ul>
  );
}

export function PaintEditor({ set, edit }: { set: PaintSet; edit: (u: (s: PaintSet) => PaintSet) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <ul className="grid grid-cols-2 gap-2 xl:grid-cols-3 phone:grid-cols-1">
        {set.paints.map((p) => (
          <li key={p.id} className="flex items-center gap-2">
            <input type="color" value={p.hex.toLowerCase()} aria-label={`${p.name} colour`}
              onChange={(e) => edit((s) => setPaintColour(s, p.id, e.target.value))}
              className="h-12 w-12 shrink-0 cursor-pointer rounded-lg border border-line bg-transparent" />
            <input type="text" value={p.name} aria-label="Paint name"
              onChange={(e) => edit((s) => renamePaint(s, p.id, e.target.value))}
              className="min-h-12 min-w-0 flex-1 rounded-lg border border-line bg-background px-3 text-base sm:text-sm" />
            <button type="button" aria-label={`Remove ${p.name}`}
              onClick={() => edit((s) => removePaint(s, p.id))}
              className="h-12 w-12 shrink-0 rounded-lg border border-line text-lg">×</button>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <button type="button" onClick={() => edit((s) => addPaint(s, "New paint", "#808080"))}
          className="min-h-12 rounded-xl bg-accent px-4 text-sm text-surface">＋ Add paint</button>
        <button type="button" onClick={() => edit(() => createCustomSet(STARTER_SET))}
          className="min-h-12 rounded-xl border border-line px-4 text-sm">Reset to starter</button>
      </div>
    </div>
  );
}

const EQUATION = {
  lg: { dot: 30, touch: 14, result: 62, gap: "gap-3", text: "text-[22px]", overlap: 3 },
  sm: { dot: 18, touch: 8, result: 34, gap: "gap-2", text: "text-[15px]", overlap: 2 },
};

/**
 * A recipe as a sum: one dot per part in the paint's colour, a small dot for
 * a touch, then "=" and the mixed colour. Water is a white dot with a dashed rim.
 */
export function RecipeEquation({ recipe, paints, names, size = "lg" }: {
  recipe: Recipe;
  paints: Map<string, Paint>;
  /** Short paint names, for labels. */
  names: Map<string, string>;
  size?: "lg" | "sm";
}) {
  const base = EQUATION[size];
  if (recipe.parts.length === 0) return null;
  // Many parts: smaller, overlapping dots, so the sum still fits on one line.
  const parts = recipe.parts.reduce((n, p) => n + (p.amount >= 1 ? p.amount : 0), 0);
  const many = { lg: { dot: 24, overlap: -6, gap: "gap-2" }, sm: { dot: 16, overlap: -5, gap: "gap-1.5" } };
  const s = parts > 6 ? { ...base, ...many[size] } : base;
  const plus = <span className={`${s.text} leading-none text-muted`} aria-hidden>+</span>;
  return (
    // Wraps only where even that is too wide (a phone).
    <div className={`flex flex-wrap items-center gap-y-1.5 ${s.gap}`}>
      {recipe.parts.map((part, i) => {
        const p = paints.get(part.paintId) ?? (part.paintId === WATER.id ? WATER : undefined);
        const water = part.paintId === WATER.id;
        const name = names.get(part.paintId) ?? p?.name ?? part.paintId;
        const label = part.amount < 1 ? `a touch of ${name}` : `${part.amount} ${name}`;
        return (
          <span key={part.paintId} className={`flex items-center ${s.gap}`}>
            {i > 0 && plus}
            <span className="flex items-center" role="img" aria-label={label} title={label}>
              {part.amount < 1 ? (
                <PaintDot hex={p?.hex} size={s.touch} water={water} />
              ) : (
                Array.from({ length: part.amount }, (_, k) => (
                  <span key={k} style={{ marginLeft: k ? s.overlap : 0 }}>
                    <PaintDot hex={p?.hex} size={s.dot} water={water} />
                  </span>
                ))
              )}
            </span>
          </span>
        );
      })}
      <span className={`${s.text} leading-none text-muted`} aria-hidden>=</span>
      <span role="img" aria-label="mixed colour" className="shrink-0 rounded-full border border-ink/10"
        style={{ width: s.result, height: s.result, background: recipe.resultHex }} />
    </div>
  );
}

export function PaintDot({ hex, size, water }: { hex?: string; size: number; water?: boolean }) {
  return (
    <span className={`block shrink-0 rounded-full border ${water ? "border-dashed border-sky-500" : "border-ink/15"}`}
      style={{ width: size, height: size, background: hex ?? "transparent" }} />
  );
}

/** Overlapping dots of a paint set's colours. */
export function PaintStack({ paints, size = 26 }: { paints: Paint[]; size?: number }) {
  return (
    <span className="flex shrink-0 items-center">
      {paints.map((p, i) => (
        <span key={p.id} style={{ marginLeft: i ? -size * 0.3 : 0 }}
          className="block rounded-full border-2 border-surface"
          title={p.name}>
          <span className="block rounded-full" style={{ width: size, height: size, background: p.hex }} />
        </span>
      ))}
    </span>
  );
}
