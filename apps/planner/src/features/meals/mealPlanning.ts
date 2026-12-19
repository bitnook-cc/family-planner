import { shoppingLinesFor } from "@homebase/core";
import type { Ingredient, PlannedShoppingLine, Recipe, UnitSystem } from "@homebase/core";
import { addDateDays } from "../../lib/time";
import { meals } from "../../integrations/mealPlan";
import type { Meal, MealPlanEntry } from "../../integrations/mealPlan";

/** "Today", "Tomorrow" or "Wed 23 Dec". */
export function dayLabel(day: string, today?: string) {
  if (today && day === today) return "Today";
  if (today && day === addDateDays(today, 1)) return "Tomorrow";
  return new Intl.DateTimeFormat("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`)).replace(",", "");
}

/** The Monday on or before `date` (YYYY-MM-DD). */
export function weekStart(date: string) {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  return addDateDays(date, -((weekday + 6) % 7));
}

export function weekDays(monday: string) {
  return Array.from({ length: 7 }, (_, index) => addDateDays(monday, index));
}

/** Entries for one day, breakfast first. */
export function entriesForDay(entries: MealPlanEntry[], day: string) {
  return entries.filter((entry) => entry.day === day).sort((a, b) => meals.indexOf(a.meal) - meals.indexOf(b.meal));
}

/** Planned meals from `today` on, in order. */
export function upcomingEntries(entries: MealPlanEntry[], today: string) {
  return entries.filter((entry) => entry.day >= today)
    .sort((a, b) => a.day.localeCompare(b.day) || meals.indexOf(a.meal) - meals.indexOf(b.meal));
}

/** The meal a recipe is most likely for, from its tags. */
export function suggestedMeal(recipe: Recipe): Meal {
  return meals.find((meal) => meal !== "snack" && recipe.tags.includes(meal)) ?? (recipe.tags.includes("snack") ? "snack" : "dinner");
}

/**
 * Shopping lines for every planned recipe in `days`: each scaled to the
 * entry's servings, then merged, in metric.
 */
export function shoppingLinesForPlan(entries: MealPlanEntry[], recipes: Recipe[], days: string[], openTitles: string[], units: UnitSystem = "metric"): PlannedShoppingLine[] {
  const byId = new Map(recipes.map((recipe) => [recipe.id, recipe]));
  const scaled: Ingredient[] = [];
  for (const entry of entries) {
    const recipe = entry.recipeId ? byId.get(entry.recipeId) : undefined;
    if (!recipe || !days.includes(entry.day)) continue;
    const factor = (entry.servings ?? recipe.servings) / recipe.servings;
    for (const ingredient of recipe.ingredients) {
      scaled.push({ ...ingredient, quantity: ingredient.quantity === null ? null : Math.round(ingredient.quantity * factor * 1000) / 1000 });
    }
  }
  return shoppingLinesFor(scaled, 1, openTitles, units);
}

/** A few meals this week for the demo, from the starter collection. */
export function demoMealPlan(recipes: Recipe[], today: string): MealPlanEntry[] {
  const plan: Array<[number, Meal, string]> = [
    [0, "dinner", "starter-butter-chicken"],
    [0, "breakfast", "starter-easy-overnight-oats"],
    [1, "lunch", "starter-lentil-soup-with-kale"],
    [1, "dinner", "starter-viennese-beef-goulash-rindsgulasch"],
    [2, "dinner", "starter-cheese-dumpling-patties-kaspressknoedel"],
    [3, "dinner", "starter-greek-sheet-pan-chicken"],
    [4, "dinner", "starter-chana-masala"],
  ];
  const byId = new Map(recipes.map((recipe) => [recipe.id, recipe]));
  return plan.flatMap(([offset, meal, id], index) => {
    const recipe = byId.get(id);
    if (!recipe) return [];
    return [{ id: `demo-meal-${index}`, day: addDateDays(today, offset), meal, recipeId: recipe.id, title: recipe.title, servings: Math.max(recipe.servings, 4), note: null }];
  });
}
