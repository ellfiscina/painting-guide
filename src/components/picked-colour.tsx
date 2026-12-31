"use client";

import { useEffect, useState } from "react";
import type { Paint, PaintSet, Recipe } from "@/lib/paint";
import { colourName } from "@/lib/steps";
import { DropperIcon, type Pick } from "./eyedropper";
import { RecipeDetails } from "./recipe-details";

/** The colour taken with the eyedropper and its recipe from the chosen paints. */
export function PickedColour({ pick, set, paints, short, askRecipe }: {
  pick: Pick | null; set: PaintSet | null; paints: Map<string, Paint>; short: Map<string, string>;
  askRecipe: (hex: string, set: PaintSet) => Promise<Recipe | null>;
}) {
  const [found, setFound] = useState<{ pick: Pick; set: PaintSet; recipe: Recipe | null } | null>(null);
  useEffect(() => {
    if (!pick || !set) return;
    let current = true;
    void askRecipe(pick.hex, set).then((recipe) => {
      if (current) setFound({ pick, set, recipe });
    });
    return () => { current = false; };
  }, [pick, set, askRecipe]);
  const answer = found && found.pick === pick && found.set === set ? found : null;
  const name = pick ? colourName(pick.hex) : "";

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 pb-5 pt-4 phone:overflow-visible phone:px-4 short:px-3 short:pt-3">
      <h2 className="text-[22px]">{pick ? name : "Pick a colour"}</h2>
      {pick ? (
        <div aria-live="polite">
          <RecipeDetails name={name} hex={pick.hex} recipe={answer?.recipe ?? null} paints={paints} short={short} />
          {!answer && <p className="pt-3.5 text-[15px] text-muted">Finding the mix…</p>}
          {answer && !answer.recipe && <p className="pt-3.5 text-[15px] text-muted">No mix found. Pick the colour again.</p>}
          {answer?.recipe?.parts.length === 0 && <p className="pt-3.5 text-[15px] text-muted">Add some paints to get a mix.</p>}
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 pb-6 text-center text-muted">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-accent-soft text-accent"><DropperIcon size={28} /></span>
          <p className="max-w-[240px] text-[15px]">Press on the photo, slide to the exact spot and let go.</p>
        </div>
      )}
    </div>
  );
}
