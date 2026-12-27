import type { SupabaseClient } from "@supabase/supabase-js";
import { starterToRecipe } from "./starterRecipes";
import type { StarterRecipe } from "./starterRecipes";
import type { Recipe } from "./types";

/**
 * Recipe sets: curated collections a household subscribes to. Subscribing
 * copies the set's recipes into the household's own; recipes we add to a set
 * later arrive by themselves. The catalogue and the sets live in this folder
 * (recipeSets.json, starterRecipes.json and sets/*.json) and are published to
 * the database by scripts/publish-recipe-sets.mjs.
 */

/** A set as the browser shows it. */
export interface RecipeSet {
  id: string;
  title: string;
  description: string | null;
  recipes: RecipeSetItem[];
}

/** A recipe in a set, as much as the set's page shows of it. */
export interface RecipeSetItem {
  slug: string;
  title: string;
  photoUrl: string | null;
  summary: string | null;
  /** Prep plus cook time, when known. */
  minutes: number | null;
  tags: string[];
}

/** A set's definition in recipeSets.json. */
export interface RecipeSetDefinition {
  id: string;
  title: string;
  description: string | null;
  /** Catalogue slugs, in the order the set shows them. */
  recipes: string[];
}

export interface RecipeSetsState {
  sets: RecipeSet[];
  subscribed: string[];
}

/** Browsing and subscribing, the same for the planner and the Recipes app. */
export interface RecipeSetsSource {
  load(): Promise<RecipeSetsState>;
  /** Subscribes and copies the set's recipes in. Resolves to how many were added. */
  subscribe(setId: string): Promise<number>;
  /**
   * Adds one recipe from a set without subscribing. A recipe the household
   * already has under the same title is returned instead. Resolves to its id.
   */
  addRecipe(slug: string): Promise<string>;
  /** Stops new recipes arriving; the recipes already copied stay. */
  unsubscribe(setId: string): Promise<void>;
  /** Merges recipes that share a title. Resolves to how many were removed. */
  mergeDuplicates(): Promise<number>;
}

/** Curated recipes beyond the starter collection, one file per batch. */
const extraRecipeFiles: Array<() => Promise<{ default: unknown }>> = [
  () => import("./sets/one-pot.json"),
  () => import("./sets/more.json"),
];

/** Every curated recipe, keyed by slug, and the set definitions. */
export async function loadCatalogue(): Promise<{ recipes: Map<string, StarterRecipe>; sets: RecipeSetDefinition[] }> {
  const [starters, extra, sets] = await Promise.all([
    import("./starterRecipes.json").then((module) => module.default as StarterRecipe[]),
    Promise.all(extraRecipeFiles.map((load) => load().then((module) => module.default as StarterRecipe[]))),
    import("./recipeSets.json").then((module) => module.default as RecipeSetDefinition[]),
  ]);
  const recipes = new Map<string, StarterRecipe>();
  for (const recipe of [...starters, ...extra.flat()]) recipes.set(recipe.slug, recipe);
  return { recipes, sets };
}

const titleKey = (title: string) => title.trim().toLowerCase();

const totalMinutes = (prep: number | null | undefined, cook: number | null | undefined) =>
  prep == null && cook == null ? null : (prep ?? 0) + (cook ?? 0);

function itemFromStarter(recipe: StarterRecipe): RecipeSetItem {
  return {
    slug: recipe.slug,
    title: recipe.title,
    photoUrl: recipe.photoUrl,
    summary: recipe.summary,
    minutes: totalMinutes(recipe.prepMinutes, recipe.cookMinutes),
    tags: recipe.tags,
  };
}

/** Recipes sharing a title with another, grouped; the first of each group is the one kept. */
export function duplicateGroups(recipes: Recipe[]): Recipe[][] {
  const groups = new Map<string, Recipe[]>();
  for (const recipe of recipes) groups.set(titleKey(recipe.title), [...(groups.get(titleKey(recipe.title)) ?? []), recipe]);
  const keepFirst = (a: Recipe, b: Recipe) =>
    Number(b.id.startsWith("starter-")) - Number(a.id.startsWith("starter-")) || b.updatedAt.localeCompare(a.updatedAt);
  return [...groups.values()].filter((group) => group.length > 1).map((group) => [...group].sort(keepFirst));
}

interface SetRow {
  id: string;
  title: string;
  description: string | null;
  recipe_set_items: Array<{
    recipe_slug: string;
    position: number;
    recipe_catalogue: {
      title: string;
      photo_url: string | null;
      summary: string | null;
      prep_minutes: number | null;
      cook_minutes: number | null;
      tags: string[] | null;
    } | null;
  }>;
}

/** Sets from the shared database: subscribing copies on the server, and new set recipes arrive for every subscriber. */
export function createSupabaseSetsSource(client: SupabaseClient, householdId: string): RecipeSetsSource {
  return {
    async load() {
      const [sets, subscriptions] = await Promise.all([
        client.from("recipe_sets")
          .select("id, title, description, recipe_set_items(recipe_slug, position, recipe_catalogue(title, photo_url, summary, prep_minutes, cook_minutes, tags))")
          .order("position"),
        client.from("recipe_set_subscriptions").select("set_id").eq("household_id", householdId),
      ]);
      if (sets.error) throw sets.error;
      if (subscriptions.error) throw subscriptions.error;
      return {
        sets: ((sets.data ?? []) as unknown as SetRow[]).map((row) => ({
          id: row.id,
          title: row.title,
          description: row.description,
          recipes: [...row.recipe_set_items]
            .sort((a, b) => a.position - b.position)
            .map((item) => ({
              slug: item.recipe_slug,
              title: item.recipe_catalogue?.title ?? item.recipe_slug,
              photoUrl: item.recipe_catalogue?.photo_url ?? null,
              summary: item.recipe_catalogue?.summary ?? null,
              minutes: totalMinutes(item.recipe_catalogue?.prep_minutes, item.recipe_catalogue?.cook_minutes),
              tags: item.recipe_catalogue?.tags ?? [],
            })),
        })),
        subscribed: ((subscriptions.data ?? []) as Array<{ set_id: string }>).map((row) => row.set_id),
      };
    },
    async subscribe(setId) {
      const { data, error } = await client.rpc("subscribe_recipe_set", { p_household: householdId, p_set: setId });
      if (error) throw error;
      return Number(data ?? 0);
    },
    async addRecipe(slug) {
      const { data, error } = await client.rpc("add_catalogue_recipe", { p_household: householdId, p_slug: slug });
      if (error) throw error;
      return String(data);
    },
    async unsubscribe(setId) {
      const { error } = await client.from("recipe_set_subscriptions").delete().eq("household_id", householdId).eq("set_id", setId);
      if (error) throw error;
    },
    async mergeDuplicates() {
      const { data, error } = await client.rpc("merge_duplicate_recipes", { p_household: householdId });
      if (error) throw error;
      return Number(data ?? 0);
    },
  };
}

/** Where the demo keeps its recipes: the app's own list, in this browser. */
export interface LocalRecipes {
  list(): Promise<Recipe[]>;
  add(recipes: Recipe[]): Promise<void>;
  remove(ids: string[]): Promise<void>;
}

interface LocalSubscriptions {
  /** Set id → catalogue slugs already offered, so deleted copies stay deleted. */
  [setId: string]: string[];
}

/**
 * The demo's sets: the curated sets bundled with the app, with subscriptions
 * kept in this browser. Copies use the catalogue slug as their id
 * (`starter-<slug>`), so nothing is added twice. Loading the sets also brings
 * subscribed sets up to date, as the server does for real households.
 */
export function createLocalSetsSource(storageKey: string, recipes: LocalRecipes): RecipeSetsSource {
  const read = (): LocalSubscriptions => {
    try {
      return JSON.parse(localStorage.getItem(storageKey) ?? "{}") as LocalSubscriptions;
    } catch {
      return {};
    }
  };
  const write = (value: LocalSubscriptions) => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(value));
    } catch {
      // Storage blocked: subscriptions last for this visit only.
    }
  };

  /** Copies the given set's recipes that aren't offered yet; returns how many were added. */
  const sync = async (setIds: string[], fresh = false) => {
    const { recipes: catalogue, sets } = await loadCatalogue();
    const subscriptions = read();
    const existing = await recipes.list();
    const ids = new Set(existing.map((recipe) => recipe.id));
    const titles = new Set(existing.map((recipe) => titleKey(recipe.title)));
    const added: Recipe[] = [];
    for (const set of sets.filter((candidate) => setIds.includes(candidate.id))) {
      const offered = new Set(fresh ? [] : subscriptions[set.id] ?? []);
      for (const slug of set.recipes) {
        const recipe = catalogue.get(slug);
        if (!recipe || offered.has(slug)) continue;
        offered.add(slug);
        const copy = starterToRecipe(recipe);
        if (ids.has(copy.id) || titles.has(titleKey(copy.title))) continue;
        ids.add(copy.id);
        titles.add(titleKey(copy.title));
        added.push(copy);
      }
      subscriptions[set.id] = [...offered];
    }
    if (added.length) await recipes.add(added);
    write(subscriptions);
    return added.length;
  };

  return {
    async load() {
      const { recipes: catalogue, sets } = await loadCatalogue();
      const subscribed = Object.keys(read());
      if (subscribed.length) await sync(subscribed);
      return {
        sets: sets.map((set) => ({
          id: set.id,
          title: set.title,
          description: set.description,
          recipes: set.recipes.flatMap((slug) => {
            const recipe = catalogue.get(slug);
            return recipe ? [itemFromStarter(recipe)] : [];
          }),
        })),
        subscribed,
      };
    },
    subscribe: (setId) => sync([setId], true),
    async addRecipe(slug) {
      const { recipes: catalogue } = await loadCatalogue();
      const recipe = catalogue.get(slug);
      if (!recipe) throw new Error(`No catalogue recipe ${slug}`);
      const copy = starterToRecipe(recipe);
      const existing = (await recipes.list()).find((candidate) => candidate.id === copy.id || titleKey(candidate.title) === titleKey(copy.title));
      if (existing) return existing.id;
      await recipes.add([copy]);
      return copy.id;
    },
    async unsubscribe(setId) {
      const subscriptions = read();
      delete subscriptions[setId];
      write(subscriptions);
    },
    async mergeDuplicates() {
      const extra = duplicateGroups(await recipes.list()).flatMap((group) => group.slice(1).map((recipe) => recipe.id));
      if (extra.length) await recipes.remove(extra);
      return extra.length;
    },
  };
}
