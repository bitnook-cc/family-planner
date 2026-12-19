import { categoriseShoppingItem } from "../shopping/categorise";
import { normalizeShoppingName } from "../shopping/names";
import { parseShoppingLine } from "../shopping/parsing";
import type { Ingredient, ShoppingLine } from "./types";
import { convertAmount, convertTemperatures } from "./units";
import type { UnitSystem } from "./units";

const bullet = /^\s*(?:[-*•·◦▪]|\d+[.)](?=\s))\s*/;

/** One ingredient per line, in the forms people write them: "500g beef mince", "1 onion, diced", "salt". */
export function parseIngredients(text: string): Ingredient[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(bullet, ""))
    .map(parseShoppingLine)
    .filter((line) => line !== null)
    .map((line) => ({ name: line.title, quantity: line.quantity, unit: line.unit, note: line.note }))
    .slice(0, 100);
}

const fractions: Array<[number, string]> = [[0.25, "¼"], [1 / 3, "⅓"], [0.5, "½"], [2 / 3, "⅔"], [0.75, "¾"]];

/** Kitchen-friendly amounts: whole numbers, common fractions below 10, otherwise one decimal. */
export function formatQuantity(value: number) {
  const whole = Math.floor(value);
  const rest = value - whole;
  if (rest < 0.02) return String(whole);
  if (rest > 0.98) return String(whole + 1);
  if (value < 10) {
    const fraction = fractions.find(([amount]) => Math.abs(rest - amount) < 0.02);
    if (fraction) return `${whole || ""}${fraction[1]}`;
  }
  return String(Math.round(value * 10) / 10);
}

export function scaleQuantity(quantity: number | null, factor: number) {
  return quantity === null ? null : Math.round(quantity * factor * 1000) / 1000;
}

/** "500 g beef mince, diced" for display, scaled by `factor` and shown in the preferred units. */
export function formatIngredient(ingredient: Ingredient, factor = 1, system: UnitSystem = "original") {
  const { quantity, unit } = convertAmount({ quantity: scaleQuantity(ingredient.quantity, factor), unit: ingredient.unit }, system);
  const amount = [quantity === null ? null : formatQuantity(quantity), unit].filter(Boolean).join(" ");
  return `${amount ? `${amount} ` : ""}${ingredient.name}${ingredient.note ? `, ${ingredient.note}` : ""}`;
}

const vulgar: Record<string, number> = { "½": 0.5, "¼": 0.25, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3 };

/** "1", "1.5", "1,5", "1/2", "1 1/2", "½" or "1½" as a number. */
export function parseAmount(text: string): number | null {
  const value = text.trim().replace(",", ".");
  const match = /^(\d+(?:\.\d+)?)?\s*(?:(\d+)\/(\d+)|([½¼¾⅓⅔]))?$/.exec(value);
  if (!match || (!match[1] && !match[2] && !match[4])) return null;
  if (match[2] && match[1]?.includes(".")) return null;
  const whole = match[1] ? Number(match[1]) : 0;
  const part = match[2] ? Number(match[2]) / Number(match[3]) : match[4] ? vulgar[match[4]] : 0;
  const total = whole + part;
  return Number.isFinite(total) && total > 0 ? total : null;
}

/** An amount tag in a method step: `{250 ml}`, `{1 1/2 cups}`, `{2 tbsp}`, `{180°C}`. */
const amountTag = /\{([^{}\n]{1,40})\}/g;
const tagParts = /^\s*([\d.,/\s½¼¾⅓⅔]*[\d½¼¾⅓⅔])\s*(.*?)\s*$/;
const temperature = /^°?\s*[CF]$/i;
const duration = /^(?:s|secs?|seconds?|mins?|minutes?|h|hrs?|hours?|days?)$/i;

/**
 * Method text for display: tagged amounts like `{250 ml}` are scaled to the
 * servings and shown in the preferred units, and oven temperatures are converted.
 */
export function formatMethod(text: string, factor = 1, system: UnitSystem = "original") {
  const amounts = text.replace(amountTag, (tag, inner: string) => {
    const parts = tagParts.exec(inner);
    const quantity = parts ? parseAmount(parts[1]) : null;
    if (!parts || quantity === null) return inner.trim();
    const unit = parts[2] || null;
    if (unit && temperature.test(unit)) return `${parts[1].trim()}°${unit.replace(/[°\s]/g, "").toUpperCase()}`;
    // Times don't change with the servings.
    if (unit && duration.test(unit)) return `${parts[1].trim()} ${unit}`;
    const converted = convertAmount({ quantity: scaleQuantity(quantity, factor), unit }, system);
    return [formatQuantity(converted.quantity ?? quantity), converted.unit].filter(Boolean).join(" ");
  });
  return convertTemperatures(amounts, system);
}

/** The editable text form; reads back to the same ingredients. */
export function ingredientsToText(ingredients: Ingredient[]) {
  return ingredients
    .map((ingredient) => {
      const amount = [ingredient.quantity === null ? null : String(ingredient.quantity), ingredient.unit].filter(Boolean).join(" ");
      return `${amount ? `${amount} ` : ""}${ingredient.name}${ingredient.note ? `, ${ingredient.note}` : ""}`;
    })
    .join("\n");
}

export interface PlannedShoppingLine extends ShoppingLine {
  /** Already on the shopping list (not ticked off). */
  onList: boolean;
}

/**
 * The shopping lines for cooking a recipe at `servings`: scaled, converted to
 * the preferred units, with repeated
 * ingredients in the same unit merged, categorised like the planner does, and
 * flagged when the list already has them.
 */
export function shoppingLinesFor(ingredients: Ingredient[], factor: number, openTitles: string[], system: UnitSystem = "original"): PlannedShoppingLine[] {
  const onList = new Set(openTitles.map(normalizeShoppingName));
  const merged = new Map<string, PlannedShoppingLine>();
  for (const ingredient of ingredients) {
    // Converting first lets "1 cup milk" and "250 ml milk" add up; metric adds up
    // in g and ml, and shows kg and l once the totals are in.
    const converted = convertAmount({ quantity: scaleQuantity(ingredient.quantity, factor), unit: ingredient.unit }, system);
    const { quantity, unit } = system === "metric" ? toBaseMetric(converted) : converted;
    const key = `${normalizeShoppingName(ingredient.name)}|${unit ?? ""}`;
    const existing = merged.get(key);
    if (existing) {
      existing.quantity = existing.quantity === null || quantity === null ? null : Math.round((existing.quantity + quantity) * 1000) / 1000;
      continue;
    }
    merged.set(key, {
      title: ingredient.name,
      quantity,
      unit,
      note: null,
      category: categoriseShoppingItem(ingredient.name),
      onList: onList.has(normalizeShoppingName(ingredient.name)),
    });
  }
  const lines = [...merged.values()];
  return system === "metric" ? lines.map((line) => ({ ...line, ...convertAmount({ quantity: line.quantity, unit: line.unit }, "metric") })) : lines;
}

function toBaseMetric(amount: { quantity: number | null; unit: string | null }) {
  if (amount.quantity === null) return amount;
  if (amount.unit === "kg") return { quantity: Math.round(amount.quantity * 1000 * 1000) / 1000, unit: "g" };
  if (amount.unit === "l") return { quantity: Math.round(amount.quantity * 1000 * 1000) / 1000, unit: "ml" };
  return amount;
}

export function totalMinutes(recipe: { prepMinutes: number | null; cookMinutes: number | null }) {
  if (recipe.prepMinutes === null && recipe.cookMinutes === null) return null;
  return (recipe.prepMinutes ?? 0) + (recipe.cookMinutes ?? 0);
}

export function formatMinutes(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}
