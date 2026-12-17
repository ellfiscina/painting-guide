"use client";

import { useEffect, useMemo, useState } from "react";
import {
  BUILT_IN_SETS,
  STARTER_SET,
  addPaint,
  createCustomSet,
  parsePaintSet,
  removePaint,
  renamePaint,
  setPaintColour,
  type Paint,
  type PaintSet,
  type Recipe,
  type Swatch,
  WATER,
} from "@/lib/paint";

const CUSTOM_KEY = "paint-guide:custom-set";

export type PaintSets = {
  current: PaintSet;
  currentId: string;
  choose: (id: string) => void;
  custom: PaintSet;
  editCustom: (update: (set: PaintSet) => PaintSet) => void;
};

/** Built-in sets plus one custom set, kept in localStorage (lab only). */
export function usePaintSets(): PaintSets {
  const [currentId, choose] = useState(STARTER_SET.id);
  const [custom, setCustom] = useState<PaintSet>(() => createCustomSet(STARTER_SET));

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

  const current = useMemo(
    () => (currentId === custom.id ? custom : BUILT_IN_SETS.find((s) => s.id === currentId)!),
    [currentId, custom],
  );
  return { current, currentId, choose, custom, editCustom };
}

export function PalettePanel({ palette, sets, busy }: { palette: Swatch[]; sets: PaintSets; busy: boolean }) {
  const [editing, setEditing] = useState(false);
  const paints = new Map(sets.current.paints.map((p) => [p.id, p]));
  const counts = { good: 0, close: 0, "cannot-match": 0 };
  for (const s of palette) counts[s.recipe.quality]++;
  const total = palette.reduce((n, s) => n + s.count, 0);

  return (
    <figure className={`flex flex-col gap-4 rounded-2xl bg-surface p-4 shadow-sm transition-opacity ${busy ? "opacity-70" : ""}`}>
      <div className="flex flex-wrap items-center gap-3">
        <figcaption className="mr-auto text-sm text-muted">
          Palette · {palette.length} colours · {counts.good} good · {counts.close} close · {counts["cannot-match"]} no match
        </figcaption>
        <div className="flex rounded-xl border border-line p-1" role="radiogroup" aria-label="Paint set">
          {[...BUILT_IN_SETS, sets.custom].map((s) => (
            <button key={s.id} type="button" role="radio" aria-checked={sets.currentId === s.id}
              onClick={() => sets.choose(s.id)}
              className={`min-h-12 rounded-lg px-4 text-sm ${sets.currentId === s.id ? "bg-accent text-surface" : ""}`}>
              {s.name}
            </button>
          ))}
        </div>
        {sets.currentId === sets.custom.id && (
          <button type="button" onClick={() => setEditing((e) => !e)}
            className="min-h-12 rounded-xl border border-line px-4 text-sm">
            {editing ? "Done" : "Edit paints"}
          </button>
        )}
      </div>

      {editing && sets.currentId === sets.custom.id ? (
        <PaintEditor set={sets.custom} edit={sets.editCustom} />
      ) : (
        <PaintLegend paints={sets.current.paints} />
      )}

      <ul className="grid grid-cols-2 gap-3 xl:grid-cols-3">
        {palette.map((s) => (
          <SwatchRow key={s.id} swatch={s} paints={paints} share={total ? s.count / total : 0} />
        ))}
      </ul>
    </figure>
  );
}

function SwatchRow({ swatch, paints, share }: { swatch: Swatch; paints: Map<string, Paint>; share: number }) {
  const r = swatch.recipe;
  return (
    <li className="flex items-center gap-3 rounded-xl border border-line p-2">
      <div className="flex h-16 w-24 shrink-0 overflow-hidden rounded-lg border border-line"
        title={`Photo ${swatch.hex} · mix ${r.resultHex}`}>
        <span className="flex-1" style={{ background: swatch.hex }} />
        <span className="flex-1" style={{ background: r.resultHex || "transparent" }} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <RecipeDots recipe={r} paints={paints} />
        <span className="text-xs tabular-nums text-muted">
          <QualityMark quality={r.quality} /> ΔE {Number.isFinite(r.deltaE) ? r.deltaE.toFixed(1) : "–"} ·{" "}
          {(share * 100).toFixed(share < 0.01 ? 1 : 0)}%
        </span>
      </div>
    </li>
  );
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
function Dot({ hex, small, water }: { hex?: string; small?: boolean; water?: boolean }) {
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

function PaintLegend({ paints }: { paints: Paint[] }) {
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

function PaintEditor({ set, edit }: { set: PaintSet; edit: (u: (s: PaintSet) => PaintSet) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <ul className="grid grid-cols-2 gap-2 xl:grid-cols-3">
        {set.paints.map((p) => (
          <li key={p.id} className="flex items-center gap-2">
            <input type="color" value={p.hex.toLowerCase()} aria-label={`${p.name} colour`}
              onChange={(e) => edit((s) => setPaintColour(s, p.id, e.target.value))}
              className="h-12 w-12 shrink-0 cursor-pointer rounded-lg border border-line bg-transparent" />
            <input type="text" value={p.name} aria-label="Paint name"
              onChange={(e) => edit((s) => renamePaint(s, p.id, e.target.value))}
              className="min-h-12 min-w-0 flex-1 rounded-lg border border-line bg-background px-3 text-sm" />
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
