import type { SupabaseClient } from "@supabase/supabase-js";
import type { Ingredient, Recipe, RecipeDraft, RecipeStore } from "./types";

interface RecipeRow {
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

const columns = "id, title, summary, servings, prep_minutes, cook_minutes, fridge_days, freezer_friendly, ingredients, method, tags, source_url, photo_url, updated_at";

function toRecipe(row: RecipeRow): Recipe {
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

function toFields(draft: RecipeDraft) {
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

/** The household's recipes and shopping list in the shared Supabase project. */
export function createHouseholdStore(client: SupabaseClient, householdId: string, userId: string): RecipeStore {
  return {
    kind: "household",
    async list() {
      const { data, error } = await client.from("recipes").select(columns).eq("household_id", householdId).order("title");
      if (error) throw error;
      return ((data ?? []) as RecipeRow[]).map(toRecipe);
    },
    async save(draft) {
      const fields = toFields(draft);
      const query = draft.id
        ? client.from("recipes").update({ ...fields, updated_at: new Date().toISOString() }).eq("household_id", householdId).eq("id", draft.id)
        : client.from("recipes").insert({ ...fields, id: crypto.randomUUID(), household_id: householdId, created_by: userId });
      const { data, error } = await query.select(columns).single();
      if (error) throw error;
      return toRecipe(data as RecipeRow);
    },
    async addMany(drafts) {
      if (!drafts.length) return [];
      const { data, error } = await client.from("recipes")
        .insert(drafts.map((draft) => ({ ...toFields(draft), id: crypto.randomUUID(), household_id: householdId, created_by: userId })))
        .select(columns);
      if (error) throw error;
      return ((data ?? []) as RecipeRow[]).map(toRecipe);
    },
    async remove(id) {
      const { error } = await client.from("recipes").delete().eq("household_id", householdId).eq("id", id);
      if (error) throw error;
    },
    async openShoppingTitles() {
      const { data, error } = await client.from("shopping_items").select("title").eq("household_id", householdId).is("completed_at", null);
      if (error) throw error;
      return ((data ?? []) as Array<{ title: string }>).map((row) => row.title);
    },
    async addToShopping(lines) {
      if (!lines.length) return;
      const { error } = await client.from("shopping_items").insert(lines.map((line) => ({
        id: crypto.randomUUID(),
        household_id: householdId,
        created_by: userId,
        title: line.title,
        quantity: line.quantity,
        unit: line.unit,
        category: line.category,
        note: line.note,
      })));
      if (error) throw error;
    },
  };
}
