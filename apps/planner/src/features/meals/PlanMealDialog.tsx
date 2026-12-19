import { useMemo, useState } from "react";
import { BookOpen, X } from "lucide-react";
import { ModalBackdrop, useDialog } from "@homebase/ui";
import { recipeMatches } from "@homebase/core";
import type { Recipe } from "@homebase/core";
import { mealLabels, meals } from "../../integrations/mealPlan";
import type { Meal } from "../../integrations/mealPlan";
import { addDateDays } from "../../lib/time";
import { useMeals } from "./MealsContext";
import { dayLabel, suggestedMeal } from "./mealPlanning";

/**
 * Put a meal on the plan: a recipe (given, or searched for) or free text,
 * for a day and meal, cooked for some number of people.
 */
export function PlanMealDialog({ recipe: given, day: givenDay, today, onClose, onDone, onBrowse }: {
  recipe?: Recipe;
  day?: string;
  today: string;
  onClose: () => void;
  onDone: (message: string, day: string) => void;
  /** Leave to browse the recipes, coming back with one for this day. */
  onBrowse?: (day: string) => void;
}) {
  const { recipes, planMeal } = useMeals();
  const [recipe, setRecipe] = useState<Recipe | null>(given ?? null);
  const [query, setQuery] = useState("");
  const [freeText, setFreeText] = useState("");
  const [day, setDay] = useState(givenDay ?? today);
  const [meal, setMeal] = useState<Meal>(given ? suggestedMeal(given) : "dinner");
  const [servings, setServings] = useState(given?.servings ?? 4);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useDialog(onClose, busy);
  const days = useMemo(() => {
    const first = givenDay && givenDay < today ? givenDay : today;
    return Array.from({ length: 21 }, (_, index) => addDateDays(first, index));
  }, [givenDay, today]);
  const matches = useMemo(() => (query.trim() ? recipes.filter((candidate) => recipeMatches(candidate, query)).slice(0, 6) : []), [query, recipes]);
  const title = recipe?.title ?? freeText.trim();

  const choose = (candidate: Recipe) => {
    setRecipe(candidate);
    setMeal(suggestedMeal(candidate));
    setServings(candidate.servings);
    setQuery("");
  };

  const submit = async () => {
    if (!title) { setError("Pick a recipe or type what's planned."); return; }
    setBusy(true);
    setError(null);
    try {
      await planMeal({ day, meal, recipeId: recipe?.id ?? null, title: title.slice(0, 160), servings: recipe ? servings : null, note: null });
      const when = dayLabel(day, today);
      onDone(`${title} is planned for ${when === "Today" || when === "Tomorrow" ? when.toLowerCase() : when}.`, day);
    } catch {
      setError("The meal couldn't be planned. Check your connection and try again.");
      setBusy(false);
    }
  };

  return (
    <ModalBackdrop>
      <section aria-labelledby="plan-meal-title" aria-modal="true" className="event-dialog meal-dialog" ref={ref} role="dialog">
        <div className="event-dialog-heading">
          <h2 id="plan-meal-title">Add to meal plan</h2>
          <button aria-label="Close" disabled={busy} onClick={onClose} type="button"><X size={20} aria-hidden="true" /></button>
        </div>
        <form onSubmit={(event) => { event.preventDefault(); void submit(); }}>
          <div className="dialog-body">
            {recipe ? (
              <div className="plan-chosen">
                <strong>{recipe.title}</strong>
                {!given ? <button className="btn btn-ghost" onClick={() => setRecipe(null)} type="button">Change</button> : null}
              </div>
            ) : (
              <>
                <div className="plan-recipe-row">
                  <label>Recipe
                    <input aria-label="Find a recipe" autoFocus onChange={(event) => setQuery(event.target.value)} placeholder={recipes.length ? "Search your recipes" : "No recipes yet"} type="search" value={query} />
                  </label>
                  {onBrowse ? (
                    <button className="btn btn-secondary" onClick={() => onBrowse(day)} type="button"><BookOpen size={18} aria-hidden="true" />Browse recipes</button>
                  ) : null}
                </div>
                {query.trim() && !matches.length ? <p className="subtle plan-no-match">No recipes match “{query.trim()}”.</p> : null}
                {matches.length ? (
                  <ul className="plan-matches" aria-label="Matching recipes">
                    {matches.map((candidate) => (
                      <li key={candidate.id}><button onClick={() => choose(candidate)} type="button">{candidate.title}</button></li>
                    ))}
                  </ul>
                ) : null}
                <label>Or something else
                  <input maxLength={160} onChange={(event) => setFreeText(event.target.value)} placeholder="Leftovers, pizza night…" value={freeText} />
                </label>
              </>
            )}
            <div className="plan-fields">
              <label>Day
                <select onChange={(event) => setDay(event.target.value)} value={day}>
                  {days.map((option) => <option key={option} value={option}>{dayLabel(option, today)}</option>)}
                </select>
              </label>
              <label>Meal
                <select onChange={(event) => setMeal(event.target.value as Meal)} value={meal}>
                  {meals.map((option) => <option key={option} value={option}>{mealLabels[option]}</option>)}
                </select>
              </label>
              {recipe ? (
                <label>Serves
                  <input inputMode="numeric" max={100} min={1} onChange={(event) => setServings(Math.min(100, Math.max(1, Number(event.target.value) || 1)))} type="number" value={servings} />
                </label>
              ) : null}
            </div>
            {error ? <p className="settings-error" role="alert">{error}</p> : null}
          </div>
          <div className="dialog-footer">
            <button className="btn btn-secondary" disabled={busy} onClick={onClose} type="button">Cancel</button>
            <button className="btn" disabled={busy || !title} type="submit">{busy ? "Adding…" : "Add to plan"}</button>
          </div>
        </form>
      </section>
    </ModalBackdrop>
  );
}
