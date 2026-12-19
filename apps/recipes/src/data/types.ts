import type { Recipe, RecipeDraft, ShoppingLine } from "@homebase/core";

export type { Ingredient, Recipe, RecipeDraft, ShoppingLine } from "@homebase/core";

/**
 * Where recipes live: the household's Supabase data, or the browser in the
 * demo. Both write "Add to shopping" lines to the matching shopping list.
 */
export interface RecipeStore {
  kind: "household" | "demo";
  list(): Promise<Recipe[]>;
  save(draft: RecipeDraft): Promise<Recipe>;
  /** Adds several new recipes at once (the starter collection). */
  addMany(drafts: RecipeDraft[]): Promise<Recipe[]>;
  remove(id: string): Promise<void>;
  /** Titles of shopping items not yet ticked off, to avoid adding them twice. */
  openShoppingTitles(): Promise<string[]>;
  addToShopping(lines: ShoppingLine[]): Promise<void>;
}
