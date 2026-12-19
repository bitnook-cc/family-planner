import type { Ingredient, Recipe, RecipeDraft } from "./types";

/** A row of public.recipes. */
export interface RecipeRow {
  id: string;
  title: string;
  summary: string | null;
  servings: number;
  prep_minutes: number | null;
  cook_minutes: number | null;
  fridge_days: number | null;
  freezer_friendly: boolean;
  ingredients: Ingredient[];
  method: string | null;
  tags: string[];
  source_url: string | null;
  photo_url: string | null;
  updated_at: string;
}

export const recipeColumns = "id, title, summary, servings, prep_minutes, cook_minutes, fridge_days, freezer_friendly, ingredients, method, tags, source_url, photo_url, updated_at";

export function toRecipe(row: RecipeRow): Recipe {
  return {
    id: row.id,
    title: row.title,
    summary: row.summary,
    servings: row.servings,
    prepMinutes: row.prep_minutes,
    cookMinutes: row.cook_minutes,
    fridgeDays: row.fridge_days,
    freezerFriendly: row.freezer_friendly,
    ingredients: (row.ingredients ?? []).map((ingredient) => ({
      name: ingredient.name,
      quantity: ingredient.quantity ?? null,
      unit: ingredient.unit ?? null,
      note: ingredient.note ?? null,
    })),
    method: row.method,
    tags: row.tags ?? [],
    sourceUrl: row.source_url,
    photoUrl: row.photo_url,
    updatedAt: row.updated_at,
  };
}

export function toRecipeFields(draft: RecipeDraft) {
  return {
    title: draft.title,
    summary: draft.summary,
    servings: draft.servings,
    prep_minutes: draft.prepMinutes,
    cook_minutes: draft.cookMinutes,
    fridge_days: draft.fridgeDays,
    freezer_friendly: draft.freezerFriendly,
    ingredients: draft.ingredients,
    method: draft.method,
    tags: draft.tags,
    source_url: draft.sourceUrl,
    photo_url: draft.photoUrl,
  };
}
