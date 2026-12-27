import { totalMinutes } from "./ingredients";
import type { Recipe } from "./types";

/**
 * Recipe tags stay free text; these word lists sort them into types, so the
 * recipe lists can offer a dropdown per type (cuisine, protein, …). A tag that
 * isn't listed lands under "Other".
 */
export const tagGroups = [
  { id: "meal", label: "Meal", tags: ["breakfast", "brunch", "lunch", "dinner", "snack", "dessert", "side", "starter"] },
  {
    id: "cuisine",
    label: "Cuisine",
    tags: [
      "african", "american", "asian", "australian", "austrian", "british", "cajun", "caribbean", "chinese", "french",
      "german", "greek", "hungarian", "indian", "indonesian", "irish", "italian", "japanese", "korean", "lebanese",
      "malaysian", "mediterranean", "mexican", "middle-eastern", "moroccan", "nordic", "persian", "polish", "portuguese",
      "scandinavian", "spanish", "swiss", "thai", "turkish", "vietnamese",
    ],
  },
  {
    id: "protein",
    label: "Protein",
    tags: [
      "beef", "chicken", "duck", "eggs", "fish", "lamb", "legumes", "beans", "chickpeas", "lentils", "pork", "prawns",
      "salmon", "sausage", "seafood", "tempeh", "tofu", "tuna", "turkey", "veal", "venison",
    ],
  },
  { id: "diet", label: "Diet", tags: ["vegetarian", "vegan", "pescatarian", "gluten-free", "dairy-free", "nut-free", "low-carb", "high-protein"] },
  {
    id: "dish",
    label: "Dish",
    tags: [
      "bake", "bowl", "bread", "burger", "casserole", "cocktail", "curry", "drink", "dumplings", "meatballs", "noodles", "pasta", "pie", "pizza",
      "rice", "risotto", "roast", "salad", "sandwich", "sauce", "soup", "stew", "stir-fry", "tacos", "wrap",
    ],
  },
  {
    id: "cooking",
    label: "Cooking",
    tags: ["air-fryer", "bbq", "grill", "instant-pot", "no-cook", "one-pan", "one-pot", "oven", "pressure-cooker", "sheet-pan", "slow-cooked", "slow-cooker"],
  },
] as const;

export type TagGroupId = (typeof tagGroups)[number]["id"] | "other";

/** A recipe counts as quick when it's tagged so or takes this long or less. */
export const quickMinutes = 30;

/** Tags the toggles already cover, kept out of the dropdowns. */
const toggleTags = new Set(["quick"]);

const groupOf = new Map<string, TagGroupId>(tagGroups.flatMap((group) => group.tags.map((tag) => [tag, group.id] as const)));

export function tagGroup(tag: string): TagGroupId {
  return groupOf.get(tag.trim().toLowerCase()) ?? "other";
}

export interface RecipeFilters {
  quick: boolean;
  freezes: boolean;
  /** At most one tag per type. */
  tags: Partial<Record<TagGroupId, string>>;
}

export const noFilters: RecipeFilters = { quick: false, freezes: false, tags: {} };

export function hasFilters(filters: RecipeFilters) {
  return filters.quick || filters.freezes || Object.values(filters.tags).some(Boolean);
}

export function isQuick(recipe: Recipe) {
  const minutes = totalMinutes(recipe);
  return recipe.tags.includes("quick") || (minutes !== null && minutes <= quickMinutes);
}

export function matchesFilters(recipe: Recipe, filters: RecipeFilters) {
  if (filters.quick && !isQuick(recipe)) return false;
  if (filters.freezes && !recipe.freezerFriendly) return false;
  return Object.values(filters.tags).every((tag) => !tag || recipe.tags.includes(tag));
}

export interface FilterGroup {
  id: TagGroupId;
  label: string;
  /** The tags in use, most-used first, with how many recipes have each. */
  options: Array<{ tag: string; count: number }>;
}

/** The dropdowns worth showing for these recipes: only types with tags in use. */
export function filterGroups(recipes: Recipe[]): FilterGroup[] {
  const counts = new Map<string, number>();
  for (const tag of recipes.flatMap((recipe) => recipe.tags)) {
    if (!toggleTags.has(tag)) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  const groups: FilterGroup[] = [...tagGroups.map(({ id, label }) => ({ id, label, options: [] as FilterGroup["options"] })), { id: "other", label: "Other", options: [] }];
  for (const [tag, count] of counts) groups.find((group) => group.id === tagGroup(tag))!.options.push({ tag, count });
  for (const group of groups) group.options.sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
  return groups.filter((group) => group.options.length);
}

/** "middle-eastern" → "Middle eastern", for dropdown labels. */
export function tagLabel(tag: string) {
  const words = tag.replaceAll("-", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}
