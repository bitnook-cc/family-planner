import { createLocalSetsSource, loadStarterRecipes, normalizeShoppingName } from "@homebase/core";
import type { Recipe, RecipeStore, ShoppingLine } from "./types";

const recipesKey = "homebase-recipes:demo:recipes:v2";
const shoppingKey = "homebase-recipes:demo:shopping";

function read<T>(key: string, fallback: T): T {
  try {
    const stored = localStorage.getItem(key);
    return stored ? (JSON.parse(stored) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage blocked: the demo still works for this visit.
  }
}

/**
 * Recipes kept in this browser, starting from the starter collection (or the
 * given recipes, for tests). Its shopping list is a stand-in for the planner's.
 */
export function createDemoStore(initial?: Recipe[]): RecipeStore {
  let recipes: Recipe[] | null = initial ?? read<Recipe[] | null>(recipesKey, null);
  const store: RecipeStore = {
    kind: "demo",
    // The bundled sets, with subscriptions kept in this browser.
    sets: createLocalSetsSource("homebase-recipes:demo:recipe-sets", {
      list: () => store.list(),
      add: async (added) => { await store.addMany(added); },
      remove: async (ids) => { for (const id of ids) await store.remove(id); },
    }),
    async list() {
      recipes ??= await loadStarterRecipes();
      return recipes;
    },
    async addMany(drafts) {
      const added = drafts.map((draft): Recipe => ({ ...draft, id: draft.id ?? crypto.randomUUID(), updatedAt: new Date().toISOString() }));
      recipes = [...(recipes ?? []), ...added];
      write(recipesKey, recipes);
      return added;
    },
    async save(draft) {
      const recipe: Recipe = { ...draft, id: draft.id ?? crypto.randomUUID(), updatedAt: new Date().toISOString() };
      const current = recipes ?? [];
      recipes = draft.id ? current.map((existing) => (existing.id === draft.id ? recipe : existing)) : [...current, recipe];
      write(recipesKey, recipes);
      return recipe;
    },
    async remove(id) {
      recipes = (recipes ?? []).filter((recipe) => recipe.id !== id);
      write(recipesKey, recipes);
    },
    async openShoppingTitles() {
      return read<ShoppingLine[]>(shoppingKey, []).map((line) => line.title);
    },
    async addToShopping(lines) {
      const list = read<ShoppingLine[]>(shoppingKey, []);
      const titles = new Set(list.map((line) => normalizeShoppingName(line.title)));
      write(shoppingKey, [...list, ...lines.filter((line) => !titles.has(normalizeShoppingName(line.title)))]);
    },
  };
  return store;
}
