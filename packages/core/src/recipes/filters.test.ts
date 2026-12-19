import { describe, expect, it } from "vitest";
import { filterGroups, hasFilters, matchesFilters, noFilters, tagGroup, tagLabel } from "./filters";
import { loadStarterRecipes } from "./starterRecipes";
import type { Recipe } from "./types";

const recipe = (title: string, tags: string[], minutes: [number | null, number | null] = [10, 60], freezerFriendly = false): Recipe => ({
  id: title, title, summary: null, servings: 4, prepMinutes: minutes[0], cookMinutes: minutes[1], fridgeDays: null,
  freezerFriendly, ingredients: [], method: null, tags, sourceUrl: null, photoUrl: null, updatedAt: "2026-12-01T00:00:00Z",
});

describe("recipe filters", () => {
  it("sorts tags into types, with the rest under Other", () => {
    expect(tagGroup("indian")).toBe("cuisine");
    expect(tagGroup("Chicken")).toBe("protein");
    expect(tagGroup("gluten-free")).toBe("diet");
    expect(tagGroup("curry")).toBe("dish");
    expect(tagGroup("slow-cooker")).toBe("cooking");
    expect(tagGroup("dinner")).toBe("meal");
    expect(tagGroup("grandma's")).toBe("other");
    expect(tagLabel("middle-eastern")).toBe("Middle eastern");
  });

  it("offers only the types in use, most-used tags first", () => {
    const groups = filterGroups([
      recipe("Butter chicken", ["indian", "chicken", "dinner", "quick"]),
      recipe("Dal", ["indian", "vegan", "dinner"]),
      recipe("Goulash", ["austrian", "beef", "family"]),
    ]);
    expect(groups.map((group) => group.id)).toEqual(["meal", "cuisine", "protein", "diet", "other"]);
    expect(groups.find((group) => group.id === "cuisine")!.options).toEqual([{ tag: "indian", count: 2 }, { tag: "austrian", count: 1 }]);
    // "quick" is the Quick toggle, not a dropdown option.
    expect(groups.flatMap((group) => group.options.map((option) => option.tag))).not.toContain("quick");
  });

  it("combines the toggles and one tag per type", () => {
    const curry = recipe("Curry", ["indian", "chicken"], [10, 15], true);
    const stew = recipe("Stew", ["austrian", "beef"], [20, 120], true);
    const tagged = recipe("Salad", ["quick", "vegan"], [null, null]);
    expect(matchesFilters(curry, { ...noFilters, quick: true })).toBe(true);
    expect(matchesFilters(stew, { ...noFilters, quick: true })).toBe(false);
    expect(matchesFilters(tagged, { ...noFilters, quick: true })).toBe(true);
    expect(matchesFilters(tagged, { ...noFilters, freezes: true })).toBe(false);
    expect(matchesFilters(curry, { ...noFilters, tags: { cuisine: "indian", protein: "chicken" } })).toBe(true);
    expect(matchesFilters(curry, { ...noFilters, tags: { cuisine: "indian", protein: "beef" } })).toBe(false);
    expect(hasFilters(noFilters)).toBe(false);
    expect(hasFilters({ ...noFilters, tags: { cuisine: undefined } })).toBe(false);
    expect(hasFilters({ ...noFilters, tags: { meal: "dinner" } })).toBe(true);
  });

  it("gives every starter tag a type", async () => {
    const recipes = await loadStarterRecipes();
    const other = filterGroups(recipes).find((group) => group.id === "other");
    expect(other).toBeUndefined();
  });
});
