"use client";

import { useState } from "react";
import { BUILT_IN_SETS, type Paint, type Swatch } from "@/lib/paint";
import { PaintEditor, PaintLegend, QualityMark, RecipeDots, type PaintSets } from "@/components/paints";

export { QualityMark, RecipeDots, usePaintSets, type PaintSets } from "@/components/paints";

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

