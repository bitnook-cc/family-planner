import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseSetsSource, recipeColumns as columns, toRecipe, toRecipeFields as toFields } from "@homebase/core";
import type { RecipeRow } from "@homebase/core";
import type { RecipeStore } from "./types";

/** The household's recipes and shopping list in the shared Supabase project. */
export function createHouseholdStore(client: SupabaseClient, householdId: string, userId: string): RecipeStore {
  return {
    kind: "household",
    sets: createSupabaseSetsSource(client, householdId),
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
