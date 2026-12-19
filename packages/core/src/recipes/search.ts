import type { Recipe } from "./types";

/** Lowercase, with ß as ss and accents dropped, so "knodel" finds "Knödel" and "griess" finds "Grieß". */
function searchable(text: string) {
  return text.toLowerCase().replace(/ß/g, "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export function recipeMatches(recipe: Recipe, query: string) {
  const text = searchable([recipe.title, recipe.summary, ...recipe.tags, ...recipe.ingredients.map((ingredient) => ingredient.name)].join(" "));
  // "oe" for "ö" and the like, as typed on keyboards without umlauts.
  const words = searchable(query.replace(/ae/gi, "ä").replace(/oe/gi, "ö").replace(/ue/gi, "ü")).split(/\s+/).filter(Boolean);
  const plain = searchable(query).split(/\s+/).filter(Boolean);
  return plain.every((word) => text.includes(word)) || words.every((word) => text.includes(word));
}
