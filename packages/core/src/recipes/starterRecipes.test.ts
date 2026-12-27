import { describe, expect, it } from "vitest";
import { formatMethod, ingredientsToText, parseIngredients, totalMinutes } from "./ingredients";
import starters from "./starterRecipes.json";
import more from "./sets/more.json";
import onePot from "./sets/one-pot.json";
import recipeSets from "./recipeSets.json";
import type { StarterRecipe } from "./starterRecipes";
import type { RecipeSetDefinition } from "./sets";

const recipes = starters as StarterRecipe[];
/** Every curated recipe: the starter collection and later batches for the recipe sets. */
const catalogue = [...recipes, ...(onePot as StarterRecipe[]), ...(more as StarterRecipe[])];
const sets = recipeSets as RecipeSetDefinition[];

/** The tag vocabulary the collection was written against, so search and filters stay tidy. */
const vocabulary = new Set([
  "chicken", "beef", "pork", "lamb", "turkey", "fish", "seafood", "tofu", "legumes", "eggs",
  "vegetarian", "vegan", "gluten-free", "dairy-free", "high-protein",
  "breakfast", "lunch", "dinner", "snack",
  "quick", "slow-cooked",
  "one-pan", "one-pot", "sheet-pan", "slow-cooker", "pressure-cooker", "oven", "no-cook", "soup", "curry", "salad",
  "bowl", "wrap", "pasta", "rice", "noodles", "bake", "stew", "meatballs", "casserole",
  "italian", "mexican", "indian", "thai", "chinese", "japanese", "korean", "vietnamese", "greek",
  "middle-eastern", "moroccan", "mediterranean", "american", "french", "spanish", "australian", "austrian", "german", "british",
]);
const proteins = ["chicken", "beef", "pork", "lamb", "turkey", "fish", "seafood", "tofu", "legumes", "eggs", "vegetarian", "vegan"];

describe("starter recipes", () => {
  it("is a collection of distinct recipes", () => {
    expect(recipes.length).toBeGreaterThanOrEqual(70);
    expect(recipes.length).toBeLessThanOrEqual(100);
    expect(new Set(catalogue.map((recipe) => recipe.slug)).size).toBe(catalogue.length);
    expect(new Set(catalogue.map((recipe) => recipe.title.toLowerCase())).size).toBe(catalogue.length);
    expect(new Set(catalogue.map((recipe) => recipe.sourceUrl)).size).toBe(catalogue.length);
    expect(new Set(catalogue.map((recipe) => recipe.photoUrl)).size).toBe(catalogue.length);
  });

  it("groups the catalogue into sets", () => {
    const slugs = new Set(catalogue.map((recipe) => recipe.slug));
    expect(new Set(sets.map((set) => set.id)).size).toBe(sets.length);
    for (const set of sets) {
      expect(set.id, set.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(set.recipes.length, set.id).toBeGreaterThanOrEqual(5);
      expect(new Set(set.recipes).size, set.id).toBe(set.recipes.length);
      for (const slug of set.recipes) expect(slugs, `${slug} in ${set.id}`).toContain(slug);
    }
    // Every curated recipe is in at least one set, or nobody could get it.
    const inSets = new Set(sets.flatMap((set) => set.recipes));
    expect(catalogue.filter((recipe) => !inSets.has(recipe.slug)).map((recipe) => recipe.title)).toEqual([]);
    const onePotSet = sets.find((set) => set.id === "one-pot-one-pan")!;
    for (const recipe of onePot as StarterRecipe[]) expect(onePotSet.recipes).toContain(recipe.slug);
  });

  it.each(catalogue.map((recipe) => [recipe.title, recipe] as const))("%s fits the database rules", (_title, recipe) => {
    expect(recipe.title.trim().length).toBeGreaterThan(0);
    expect(recipe.title.length).toBeLessThanOrEqual(160);
    expect((recipe.summary ?? "").length).toBeLessThanOrEqual(2000);
    expect(Number.isInteger(recipe.servings) && recipe.servings >= 1 && recipe.servings <= 100).toBe(true);
    for (const minutes of [recipe.prepMinutes, recipe.cookMinutes]) {
      if (minutes !== null) expect(Number.isInteger(minutes) && minutes >= 0 && minutes <= 1440).toBe(true);
    }
    if (recipe.fridgeDays !== null) expect(Number.isInteger(recipe.fridgeDays) && recipe.fridgeDays >= 0 && recipe.fridgeDays <= 30).toBe(true);
    expect(recipe.sourceUrl).toMatch(/^https:\/\/\S+$/);
    expect(recipe.photoUrl).toMatch(/^https:\/\/\S+$/);
    expect(recipe.method?.split("\n").filter(Boolean).length).toBeGreaterThanOrEqual(3);
    expect(recipe.ingredients.length).toBeGreaterThanOrEqual(3);
    expect(recipe.ingredients.length).toBeLessThanOrEqual(100);
    for (const ingredient of recipe.ingredients) {
      expect(ingredient.name.trim().length).toBeGreaterThan(0);
      expect(ingredient.name.length).toBeLessThanOrEqual(160);
      if (ingredient.quantity !== null) expect(ingredient.quantity).toBeGreaterThan(0);
      expect((ingredient.unit ?? "").length).toBeLessThanOrEqual(40);
      expect((ingredient.note ?? "").length).toBeLessThanOrEqual(200);
    }
    // Editing a starter recipe must not change its ingredients.
    expect(parseIngredients(ingredientsToText(recipe.ingredients))).toEqual(recipe.ingredients);
    // Every tagged amount in the method is one the app can scale and convert.
    for (const tag of recipe.method?.match(/\{[^{}]*\}/g) ?? []) {
      expect(formatMethod(tag, 2, "us"), `${tag} in ${recipe.title}`).not.toBe(tag.slice(1, -1).trim());
    }
    expect(recipe.tags.length).toBeGreaterThanOrEqual(3);
    expect(recipe.tags.length).toBeLessThanOrEqual(20);
    for (const tag of recipe.tags) expect(vocabulary).toContain(tag);
    expect(recipe.tags.some((tag) => proteins.includes(tag))).toBe(true);
  });

  it("tags speed consistently with the times", () => {
    for (const recipe of catalogue) {
      const minutes = totalMinutes(recipe);
      if (recipe.tags.includes("quick")) expect(minutes, recipe.title).not.toBeNull();
      if (recipe.tags.includes("quick")) expect(minutes!, recipe.title).toBeLessThanOrEqual(30);
      if (recipe.tags.includes("slow-cooked")) expect(minutes!, recipe.title).toBeGreaterThanOrEqual(90);
    }
  });

  it("varies proteins, diets and cooking times", () => {
    const tagged = (tag: string) => recipes.filter((recipe) => recipe.tags.includes(tag)).length;
    expect(proteins.filter((tag) => tagged(tag) > 0).length).toBeGreaterThanOrEqual(8);
    expect(tagged("vegetarian")).toBeGreaterThanOrEqual(10);
    expect(tagged("austrian")).toBeGreaterThanOrEqual(25);
    expect(tagged("quick")).toBeGreaterThanOrEqual(10);
    expect(tagged("slow-cooked")).toBeGreaterThanOrEqual(5);
    expect(recipes.filter((recipe) => recipe.freezerFriendly).length).toBeGreaterThanOrEqual(15);
  });
});
