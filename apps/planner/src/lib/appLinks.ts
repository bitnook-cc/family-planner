/** The Recipes app's address, when this deployment has one. Recipes is optional. */
export function recipesUrl(path = "/") {
  const base = import.meta.env.VITE_RECIPES_URL?.trim();
  return base ? new URL(path, base).toString() : null;
}
