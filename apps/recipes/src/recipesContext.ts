import { createContext, useContext } from "react";
import type { Recipe, RecipeDraft, RecipeStore } from "./data/types";

export interface RecipesValue {
  store: RecipeStore;
  recipes: Recipe[];
  loading: boolean;
  error: string | null;
  save: (draft: RecipeDraft) => Promise<Recipe>;
  remove: (id: string) => Promise<void>;
  /** Adds the whole starter collection. */
  addStarters: () => Promise<number>;
  reload: () => void;
}

export const RecipesContext = createContext<RecipesValue | null>(null);

export function useRecipes() {
  const value = useContext(RecipesContext);
  if (!value) throw new Error("useRecipes needs a RecipesProvider");
  return value;
}
