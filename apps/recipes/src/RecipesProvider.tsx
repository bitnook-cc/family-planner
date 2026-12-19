import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { Recipe, RecipeDraft, RecipeStore } from "./data/types";
import { RecipesContext } from "./recipesContext";
import { loadStarterRecipes } from "./data/starterRecipes";
import type { RecipesValue } from "./recipesContext";

const byTitle = (a: Recipe, b: Recipe) => a.title.localeCompare(b.title, "en-AU", { sensitivity: "base" });

/** The household's recipes, loaded once and refreshed when the tab comes back. */
/** A recipe as a new draft: the store gives it its own id. */
function toDraft(recipe: Recipe): RecipeDraft {
  const draft: RecipeDraft & Partial<Pick<Recipe, "updatedAt">> = { ...recipe };
  delete draft.id;
  delete draft.updatedAt;
  return draft;
}

export function RecipesProvider({ store, children }: { store: RecipeStore; children: ReactNode }) {
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((value) => value + 1), []);

  useEffect(() => {
    let active = true;
    store.list().then(
      (list) => { if (active) { setRecipes([...list].sort(byTitle)); setError(null); setLoading(false); } },
      () => { if (active) { setError("Recipes couldn't be loaded. Check your connection and try again."); setLoading(false); } },
    );
    return () => { active = false; };
  }, [store, version]);

  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible") reload(); };
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [reload]);

  const value = useMemo<RecipesValue>(() => ({
    store,
    recipes,
    loading,
    error,
    reload,
    save: async (draft) => {
      const saved = await store.save(draft);
      setRecipes((current) => [...current.filter((recipe) => recipe.id !== saved.id), saved].sort(byTitle));
      return saved;
    },
    addStarters: async () => {
      const starters = await loadStarterRecipes();
      const added = await store.addMany(starters.map(toDraft));
      setRecipes((current) => [...current, ...added].sort(byTitle));
      return added.length;
    },
    remove: async (id) => {
      await store.remove(id);
      setRecipes((current) => current.filter((recipe) => recipe.id !== id));
    },
  }), [store, recipes, loading, error, reload]);

  return <RecipesContext.Provider value={value}>{children}</RecipesContext.Provider>;
}
