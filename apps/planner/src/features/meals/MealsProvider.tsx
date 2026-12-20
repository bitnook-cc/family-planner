import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { createLocalSetsSource, createSupabaseSetsSource, loadStarterRecipes } from "@homebase/core";
import type { Recipe, RecipeDraft } from "@homebase/core";
import { demoDataEnabled } from "../../data/demoData";
import { createMealPlanEntry, deleteMealPlanEntry, deleteRecipe, saveRecipe as storeRecipe, getMealPlan, getRecipes } from "../../integrations/mealPlan";
import type { MealPlanEntry, MealPlanInput } from "../../integrations/mealPlan";
import { supabase } from "../../integrations/supabase/client";
import { addDateDays, zonedParts } from "../../lib/time";
import { useAuth } from "../auth/AuthContext";
import { useHousehold } from "../household/HouseholdContext";
import { MealsContext } from "./MealsContext";
import type { MealsContextValue, MealsState } from "./MealsContext";
import { demoMealPlan, weekStart } from "./mealPlanning";

const byTitle = (left: Recipe, right: Recipe) => left.title.localeCompare(right.title);

/** How far back the plan is loaded: this week and the four before it. */
const historyDays = 28;

/**
 * The household's recipes and meal plan. Signed in, they come from Supabase
 * and stay live; in the demo, the starter collection and a sample week, kept
 * in memory (tests pass their own).
 */
export function MealsProvider({ children, demoRecipes, demoEntries }: {
  children: ReactNode;
  demoRecipes?: Recipe[];
  demoEntries?: MealPlanEntry[];
}) {
  const { status, user } = useAuth();
  const { household } = useHousehold();
  const demo = status === "unconfigured";
  const householdId = household?.id ?? null;
  const signedIn = !demo && status === "signedIn" && Boolean(user) && householdId !== null;
  const timezone = household?.timezone ?? "Australia/Sydney";
  const [state, setState] = useState<MealsState>(demo && (demoRecipes || !demoDataEnabled) ? "ready" : "loading");
  const [recipes, setRecipes] = useState<Recipe[]>(demo ? demoRecipes ?? [] : []);
  const [entries, setEntries] = useState<MealPlanEntry[]>(demo ? demoEntries ?? [] : []);
  const [error, setError] = useState<string | null>(null);

  // The demo starts with the starter collection and a sample week.
  useEffect(() => {
    if (!demo || demoRecipes || !demoDataEnabled) return;
    let active = true;
    void loadStarterRecipes().then((starters) => {
      if (!active) return;
      setRecipes(starters);
      setEntries(demoEntries ?? demoMealPlan(starters, zonedParts(new Date(), timezone).date));
      setState("ready");
    });
    return () => { active = false; };
  }, [demo, demoEntries, demoRecipes, timezone]);

  const load = useCallback(async () => {
    if (!signedIn || !householdId) return;
    try {
      const from = addDateDays(weekStart(zonedParts(new Date(), timezone).date), -historyDays);
      const [nextRecipes, nextEntries] = await Promise.all([getRecipes(householdId), getMealPlan(householdId, from)]);
      setRecipes(nextRecipes);
      setEntries(nextEntries);
      setError(null);
      setState("ready");
    } catch {
      setError("Meals couldn't be loaded. Check your connection and try again.");
      setState((current) => (current === "ready" ? "ready" : "error"));
    }
  }, [householdId, signedIn, timezone]);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  useEffect(() => {
    const client = supabase;
    if (!client || !householdId || !signedIn) return;
    let timer: number | undefined;
    const reload = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void load(), 120);
    };
    const filter = `household_id=eq.${householdId}`;
    const channel = client.channel(`meals:${householdId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "meal_plan_entries", filter }, reload)
      .on("postgres_changes", { event: "*", schema: "public", table: "recipes", filter }, reload);
    channel.subscribe();
    const visible = () => { if (document.visibilityState === "visible") reload(); };
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", visible);
      void client.removeChannel(channel);
    };
  }, [householdId, load, signedIn]);

  const planMeal = useCallback(async (input: MealPlanInput) => {
    const entry: MealPlanEntry = { ...input, id: crypto.randomUUID() };
    setEntries((current) => [...current, entry]);
    if (demo) return;
    if (!householdId || !user) throw new Error("Household is unavailable");
    try {
      await createMealPlanEntry(householdId, user, entry.id, input);
    } catch (reason) {
      setEntries((current) => current.filter((existing) => existing.id !== entry.id));
      throw reason;
    }
  }, [demo, householdId, user]);

  const removeMeal = useCallback(async (id: string) => {
    let removed: MealPlanEntry | undefined;
    setEntries((current) => {
      removed = current.find((entry) => entry.id === id);
      return current.filter((entry) => entry.id !== id);
    });
    if (demo) return;
    if (!householdId) throw new Error("Household is unavailable");
    try {
      await deleteMealPlanEntry(householdId, id);
    } catch (reason) {
      if (removed) setEntries((current) => [...current, removed!]);
      throw reason;
    }
  }, [demo, householdId]);

  // Recipe sets: the server copies subscribed sets' recipes for a household;
  // the demo does the same with the bundled sets, in this browser.
  const sets = useMemo(() => {
    if (demo) {
      return createLocalSetsSource("homebase:demo:recipe-sets", {
        // Reads the latest list without re-creating the source on every change.
        list: () => new Promise<Recipe[]>((resolve) => setRecipes((current) => { resolve(current); return current; })),
        add: async (added) => setRecipes((current) => [...current, ...added].sort(byTitle)),
        remove: async (ids) => {
          setRecipes((current) => current.filter((recipe) => !ids.includes(recipe.id)));
          setEntries((current) => current.map((entry) => (entry.recipeId && ids.includes(entry.recipeId) ? { ...entry, recipeId: null } : entry)));
        },
      });
    }
    return supabase && householdId && signedIn ? createSupabaseSetsSource(supabase, householdId) : null;
  }, [demo, householdId, signedIn]);

  const saveRecipe = useCallback(async (draft: RecipeDraft) => {
    let saved: Recipe;
    if (demo) {
      const { id, ...fields } = draft;
      saved = { ...fields, id: id ?? `local-${crypto.randomUUID()}`, updatedAt: new Date().toISOString() };
    } else {
      if (!householdId || !user) throw new Error("Household is unavailable");
      saved = await storeRecipe(householdId, user, draft);
    }
    setRecipes((current) => [...current.filter((recipe) => recipe.id !== saved.id), saved].sort(byTitle));
    return saved;
  }, [demo, householdId, user]);

  const removeRecipe = useCallback(async (id: string) => {
    if (!demo) {
      if (!householdId) throw new Error("Household is unavailable");
      await deleteRecipe(householdId, id);
    }
    setRecipes((current) => current.filter((recipe) => recipe.id !== id));
    setEntries((current) => current.map((entry) => (entry.recipeId === id ? { ...entry, recipeId: null } : entry)));
  }, [demo, householdId]);

  const value = useMemo<MealsContextValue>(() => ({
    state,
    recipes,
    entries,
    error,
    canWrite: demo || signedIn,
    planMeal,
    removeMeal,
    sets,
    saveRecipe,
    removeRecipe,
    refresh: load,
  }), [demo, entries, error, load, planMeal, recipes, removeMeal, removeRecipe, saveRecipe, sets, signedIn, state]);

  return <MealsContext.Provider value={value}>{children}</MealsContext.Provider>;
}
