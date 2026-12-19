import { WATER, type Paint } from "./paints";
import type { Recipe } from "./recipe";

const SHADE_WORDS = new Set(["light", "deep", "dark", "medium", "pale", "hue"]);

/**
 * Short, lower-case names for the paints of a set: the last word of each
 * name ("Primary yellow" -> "yellow"), or the whole name when two paints
 * would share a short name ("Ultramarine blue" and "Cerulean blue").
 */
export function shortPaintNames(paints: Paint[]): Map<string, string> {
  // "Naphthol red light" is a red: a trailing shade word isn't the colour.
  const last = (p: Paint) => {
    const words = p.name.trim().toLowerCase().split(/\s+/).filter(Boolean);
    while (words.length > 1 && SHADE_WORDS.has(words.at(-1)!)) words.pop();
    return words.at(-1) || p.id;
  };
  const count = new Map<string, number>();
  for (const p of paints) count.set(last(p), (count.get(last(p)) ?? 0) + 1);
  const names = new Map(
    paints.map((p) => [p.id, count.get(last(p))! > 1 ? p.name.trim().toLowerCase() : last(p)] as const),
  );
  if (!names.has(WATER.id)) names.set(WATER.id, "water");
  return names;
}

/** A recipe in words: "2 yellow · 1 blue · touch of red". */
export function recipeText(recipe: Recipe, names: Map<string, string>): string {
  return recipe.parts
    .map((part) => {
      const name = names.get(part.paintId) ?? part.paintId;
      return part.amount < 1 ? `touch of ${name}` : `${part.amount} ${name}`;
    })
    .join(" · ");
}
