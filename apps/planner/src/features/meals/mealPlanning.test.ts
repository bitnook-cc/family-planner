import { describe, expect, it } from "vitest";
import type { Recipe } from "@homebase/core";
import type { MealPlanEntry } from "../../integrations/mealPlan";
import { dayLabel, entriesForDay, shoppingLinesForPlan, suggestedMeal, upcomingEntries, weekDays, weekStart } from "./mealPlanning";

const recipe = (id: string, servings: number, ingredients: Recipe["ingredients"], tags: string[] = []): Recipe => ({
  id, title: id, summary: null, servings, prepMinutes: null, cookMinutes: null, fridgeDays: null, freezerFriendly: false,
  ingredients, method: null, tags, sourceUrl: null, photoUrl: null, updatedAt: "2026-12-01T00:00:00Z",
});
const entry = (id: string, day: string, meal: MealPlanEntry["meal"], recipeId: string | null, servings: number | null = null): MealPlanEntry => ({
  id, day, meal, recipeId, title: recipeId ?? "Leftovers", servings, note: null,
});

describe("meal planning", () => {
  it("weeks start on Monday", () => {
    expect(weekStart("2026-12-20")).toBe("2026-12-14"); // Sunday
    expect(weekStart("2026-12-21")).toBe("2026-12-21"); // Monday
    expect(weekDays("2026-12-21")).toHaveLength(7);
    expect(weekDays("2026-12-21").at(-1)).toBe("2026-12-27");
  });

  it("names days the friendly way", () => {
    expect(dayLabel("2026-12-21", "2026-12-21")).toBe("Today");
    expect(dayLabel("2026-12-22", "2026-12-21")).toBe("Tomorrow");
    expect(dayLabel("2026-12-23", "2026-12-21")).toBe("Wed 23 Dec");
  });

  it("orders a day's meals and lists what's coming", () => {
    const entries = [entry("a", "2026-12-21", "dinner", null), entry("b", "2026-12-21", "breakfast", null), entry("c", "2026-12-20", "lunch", null)];
    expect(entriesForDay(entries, "2026-12-21").map((item) => item.id)).toEqual(["b", "a"]);
    expect(upcomingEntries(entries, "2026-12-21").map((item) => item.id)).toEqual(["b", "a"]);
  });

  it("suggests the meal from a recipe's tags", () => {
    expect(suggestedMeal(recipe("oats", 1, [], ["breakfast", "quick"]))).toBe("breakfast");
    expect(suggestedMeal(recipe("balls", 1, [], ["snack"]))).toBe("snack");
    expect(suggestedMeal(recipe("stew", 1, [], ["stew"]))).toBe("dinner");
  });

  it("shops for the week's recipes, scaled to each plan and merged", () => {
    const recipes = [
      recipe("ragu", 4, [{ name: "beef mince", quantity: 500, unit: "g", note: null }, { name: "onion", quantity: 1, unit: null, note: "diced" }]),
      recipe("chilli", 4, [{ name: "Beef mince", quantity: 250, unit: "g", note: null }, { name: "milk", quantity: 1, unit: "cup", note: null }]),
    ];
    const entries = [
      entry("1", "2026-12-21", "dinner", "ragu", 8),
      entry("2", "2026-12-23", "dinner", "chilli"),
      entry("3", "2026-12-24", "lunch", null),
      entry("4", "2026-12-30", "dinner", "ragu"), // next week
    ];
    const lines = shoppingLinesForPlan(entries, recipes, weekDays("2026-12-21"), ["Onion"]);
    expect(lines.map(({ title, quantity, unit, onList }) => ({ title, quantity, unit, onList }))).toEqual([
      { title: "beef mince", quantity: 1.25, unit: "kg", onList: false },
      { title: "onion", quantity: 2, unit: null, onList: true },
      { title: "milk", quantity: 250, unit: "ml", onList: false },
    ]);
  });
});
