import { createContext, useContext } from "react";
import type { Recipe } from "@homebase/core";
import type { MealPlanEntry, MealPlanInput } from "../../integrations/mealPlan";

export type MealsState = "loading" | "ready" | "error";

export interface MealsContextValue {
  state: MealsState;
  /** The household's recipes, kept in the Recipes app. */
  recipes: Recipe[];
  /** Planned meals from a few weeks ago onwards. */
  entries: MealPlanEntry[];
  error: string | null;
  canWrite: boolean;
  planMeal: (input: MealPlanInput) => Promise<void>;
  removeMeal: (id: string) => Promise<void>;
  refresh: () => Promise<void>;
}

export const MealsContext = createContext<MealsContextValue>({
  state: "ready",
  recipes: [],
  entries: [],
  error: null,
  canWrite: false,
  planMeal: async () => undefined,
  removeMeal: async () => undefined,
  refresh: async () => undefined,
});

export function useMeals() {
  return useContext(MealsContext);
}
