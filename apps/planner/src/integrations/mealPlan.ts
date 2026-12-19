import { recipeColumns, toRecipe } from "@homebase/core";
import type { Recipe, RecipeRow } from "@homebase/core";
import type { User } from "@supabase/supabase-js";
import { supabase } from "./supabase/client";

export const meals = ["breakfast", "lunch", "dinner", "snack"] as const;
export type Meal = (typeof meals)[number];

export const mealLabels: Record<Meal, string> = { breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner", snack: "Snack" };

export interface MealPlanEntry {
  id: string;
  /** YYYY-MM-DD */
  day: string;
  meal: Meal;
  recipeId: string | null;
  title: string;
  servings: number | null;
  note: string | null;
}

export type MealPlanInput = Omit<MealPlanEntry, "id">;

interface MealPlanRow {
  id: string;
  day: string;
  meal: Meal;
  recipe_id: string | null;
  title: string;
  servings: number | null;
  note: string | null;
}

const entryColumns = "id, day, meal, recipe_id, title, servings, note";

function client() {
  if (!supabase) throw new Error("Supabase is not configured.");
  return supabase;
}

function toEntry(row: MealPlanRow): MealPlanEntry {
  return { id: row.id, day: row.day, meal: row.meal, recipeId: row.recipe_id, title: row.title, servings: row.servings, note: row.note };
}

/** The household's recipes, written in the Recipes app. */
export async function getRecipes(householdId: string): Promise<Recipe[]> {
  const { data, error } = await client().from("recipes").select(recipeColumns).eq("household_id", householdId).order("title");
  if (error) throw error;
  return ((data ?? []) as RecipeRow[]).map(toRecipe);
}

/** Planned meals from `from` (YYYY-MM-DD) onwards. */
export async function getMealPlan(householdId: string, from: string): Promise<MealPlanEntry[]> {
  const { data, error } = await client().from("meal_plan_entries").select(entryColumns)
    .eq("household_id", householdId).gte("day", from).order("day").order("created_at");
  if (error) throw error;
  return ((data ?? []) as MealPlanRow[]).map(toEntry);
}

export async function createMealPlanEntry(householdId: string, user: Pick<User, "id">, id: string, input: MealPlanInput) {
  const { error } = await client().from("meal_plan_entries").insert({
    id,
    household_id: householdId,
    day: input.day,
    meal: input.meal,
    recipe_id: input.recipeId,
    title: input.title,
    servings: input.servings,
    note: input.note,
    created_by: user.id,
  });
  if (error) throw error;
}

export async function deleteMealPlanEntry(householdId: string, id: string) {
  const { error } = await client().from("meal_plan_entries").delete().eq("household_id", householdId).eq("id", id);
  if (error) throw error;
}
