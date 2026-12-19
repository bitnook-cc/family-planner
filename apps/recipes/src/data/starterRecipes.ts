import type { Recipe } from "./types";

/** A recipe in the starter collection, as stored in starterRecipes.json. */
export interface StarterRecipe extends Omit<Recipe, "id" | "updatedAt"> {
  /** Stable key, used as the demo's recipe id. */
  slug: string;
}

const collectedAt = "2026-12-19T00:00:00.000Z";

export function starterToRecipe({ slug, ...recipe }: StarterRecipe): Recipe {
  return { ...recipe, id: `starter-${slug}`, updatedAt: collectedAt };
}

/**
 * The starter collection: well-reviewed meal-prep recipes from popular sites,
 * with methods summarised in our own words and a link to each original.
 * Loaded on demand so it stays out of the main bundle.
 */
export async function loadStarterRecipes(): Promise<Recipe[]> {
  const module = await import("./starterRecipes.json");
  return (module.default as StarterRecipe[]).map(starterToRecipe);
}
