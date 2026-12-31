import { WATER, type Paint, type Recipe } from "@/lib/paint";
import { PaintDot } from "./paints";

const QUALITY: Record<Recipe["quality"], string> = {
  good: "Good match",
  close: "Close match",
  "cannot-match": "Closest mix. Your paints can't quite reach this colour.",
};

/** The photo's colour next to the mix, then the recipe paint by paint. Without a recipe (still being found), only the colour. */
export function RecipeDetails({ name, hex, recipe, paints, short, className = "" }: {
  name: string; hex: string; recipe: Recipe | null; paints: Map<string, Paint>; short: Map<string, string>; className?: string;
}) {
  return (
    <div className={`flex flex-col gap-3.5 ${className}`}>
      <div className="flex gap-2.5">
        <Sample hex={hex} label="In the photo" />
        <Sample hex={recipe?.resultHex ?? ""} label={recipe ? `Your mix · ${QUALITY[recipe.quality].split(".")[0].toLowerCase()}` : "Your mix"} />
      </div>
      <ul className="flex flex-col gap-2" aria-label={`Recipe for ${name}`}>
        {recipe?.parts.map((part) => {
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
      {recipe?.quality === "cannot-match" && <p className="text-[14px] text-muted">{QUALITY["cannot-match"]}</p>}
    </div>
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
