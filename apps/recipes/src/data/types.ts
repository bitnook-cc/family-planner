import type { Recipe, RecipeDraft, RecipeSetsSource, ShoppingLine } from "@homebase/core";

export type { Ingredient, Recipe, RecipeDraft, ShoppingLine } from "@homebase/core";

/**
 * Where recipes live: the household's Supabase data, or the browser in the
 * demo. Both write "Add to shopping" lines to the matching shopping list.
 */
export interface RecipeStore {
  kind: "household" | "demo";
  list(): Promise<Recipe[]>;
  save(draft: RecipeDraft): Promise<Recipe>;
  /** Adds several new recipes at once (a draft with an id keeps it). */
  addMany(drafts: RecipeDraft[]): Promise<Recipe[]>;
  /** Curated recipe sets to subscribe to. */
  sets: RecipeSetsSource;
  remove(id: string): Promise<void>;
  /** Titles of shopping items not yet ticked off, to avoid adding them twice. */
  openShoppingTitles(): Promise<string[]>;
  addToShopping(lines: ShoppingLine[]): Promise<void>;
}
