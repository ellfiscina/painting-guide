"use client";

import type { ReactNode } from "react";
import { recipeText, type Paint, type Swatch } from "@/lib/paint";
import type { Medium } from "@/lib/steps";
import { PaintLegend, RecipeEquation } from "./paints";
import { paletteSubtitle } from "./save-palette";

/**
 * The palette on paper, shown only when printing: every colour with its mix,
 * the paints and the colour-block picture.
 */
export function PrintPalette({ palette, names, paints, short, setName, allPaints, medium, image, aspect }: {
  palette: Swatch[]; names: Map<string, string>; paints: Map<string, Paint>; short: Map<string, string>;
  setName: string; allPaints: Paint[]; medium: Medium; image: ReactNode; aspect: number;
}) {
  return (
    <div className="hidden bg-white text-ink print:block">
      <div className="mb-6 flex items-start justify-between gap-8">
        <div>
          <h1 className="text-[32px] leading-tight">My palette</h1>
          <p className="text-[14px] text-muted">{paletteSubtitle(setName, medium, palette.length)}</p>
          <div className="mt-4"><PaintLegend paints={allPaints} /></div>
        </div>
        <div className="shrink-0" style={{ width: aspect >= 1 ? 220 : 220 * aspect, height: aspect >= 1 ? 220 / aspect : 220 }}>{image}</div>
      </div>
      <ul className="grid grid-cols-2 gap-x-8">
        {palette.map((s) => (
          <li key={s.id} className="flex break-inside-avoid items-center gap-4 border-t border-line py-3">
            <span className="h-12 w-12 shrink-0 rounded-full border border-ink/15" style={{ background: s.hex }} />
            <span className="flex min-w-0 flex-col gap-1.5">
              <span className="text-[15px] font-semibold">{names.get(s.id)}</span>
              <RecipeEquation recipe={s.recipe} paints={paints} names={short} size="sm" />
              <span className="text-[12px] text-muted">
                {s.recipe.quality === "cannot-match" ? "Closest mix; your paints can't quite reach this colour." : recipeText(s.recipe, short)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
