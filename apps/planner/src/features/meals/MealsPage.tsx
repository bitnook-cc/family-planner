import { startTransition, useMemo, useState } from "react";
import { Navigate, NavLink, useNavigate, useSearchParams } from "react-router-dom";
import { BookOpen, ChevronLeft, ChevronRight, Clock, Plus, Search, ShoppingBasket, Snowflake, Users, X } from "lucide-react";
import { useUnitSystem } from "@homebase/ui";
import { formatMinutes, recipeMatches, totalMinutes } from "@homebase/core";
import type { PlannedShoppingLine, Recipe } from "@homebase/core";
import { PageHeader } from "../../components/PageHeader";
import { useToast } from "../../components/Toast";
import { mealLabels } from "../../integrations/mealPlan";
import type { MealPlanEntry } from "../../integrations/mealPlan";
import { recipesUrl } from "../../lib/appLinks";
import { addDateDays, useNow, zonedParts } from "../../lib/time";
import { useHousehold } from "../household/HouseholdContext";
import { useShopping } from "../shopping/ShoppingContext";
import { useMeals } from "./MealsContext";
import { dayLabel, entriesForDay, shoppingLinesForPlan, weekDays, weekStart } from "./mealPlanning";
import { PlanMealDialog } from "./PlanMealDialog";
import { RecipePhoto } from "./RecipePhoto";
import { RecipeSheet } from "./RecipeSheet";
import { ShopDialog } from "./ShopDialog";

type Planning = { recipe?: Recipe; day?: string };
type Shopping = { lines: PlannedShoppingLine[]; eyebrow: string };

/** Meals: planning the week, and the household's recipes, as two sub-tabs. */
export function MealsPage({ tab }: { tab: "plan" | "recipes" }) {
  const { household } = useHousehold();
  const { recipes, state, error } = useMeals();
  const toast = useToast();
  const timezone = household?.timezone ?? "Australia/Sydney";
  const today = zonedParts(useNow(), timezone).date;
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const monday = weekStart(params.get("week") ?? today);
  const open = recipes.find((recipe) => recipe.id === params.get("recipe")) ?? null;
  // Browsing recipes to plan one for a particular day.
  const pickingFor = tab === "recipes" && /^\d{4}-\d{2}-\d{2}$/.test(params.get("for") ?? "") ? params.get("for") : null;
  const [planning, setPlanning] = useState<Planning | null>(null);
  const [shopping, setShopping] = useState<Shopping | null>(null);

  const update = (changes: Record<string, string | null>) => setParams((current) => {
    const next = new URLSearchParams(current);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key); else next.set(key, value);
    }
    return next;
  });

  // Older links to the recipes view.
  if (tab === "plan" && params.get("view") === "recipes") return <Navigate replace to="/meals/recipes" />;

  return (
    <div className="page meals-page">
      <PageHeader
        actions={(
          <nav className="segmented" aria-label="Meals">
            <NavLink end to="/meals">Plan</NavLink>
            <NavLink to="/meals/recipes">Recipes</NavLink>
          </nav>
        )}
        title="Meals"
      />
      {error ? <p className="settings-error" role="alert">{error}</p> : null}
      {state === "loading" ? <p className="subtle" role="status">Loading meals…</p> : null}
      {state !== "loading" && tab === "plan" ? (
        <WeekView
          monday={monday}
          onOpen={(id) => update({ recipe: id })}
          onPlan={(day) => setPlanning({ day })}
          onShop={setShopping}
          onWeek={(week) => update({ week: week === weekStart(today) ? null : week })}
          today={today}
        />
      ) : null}
      {state !== "loading" && tab === "recipes" ? (
        <RecipeBrowser
          onCancelPick={() => navigate("/meals")}
          onNew={() => navigate("/meals/recipes/new")}
          onOpen={(id) => update({ recipe: id })}
          pickingFor={pickingFor ? dayLabel(pickingFor, today) : null}
        />
      ) : null}
      {open && !planning && !shopping ? (
        <RecipeSheet
          onClose={() => update({ recipe: null })}
          onEdit={(recipe) => navigate(`/meals/recipes/${recipe.id}/edit`)}
          onRemoved={(recipe) => { update({ recipe: null }); toast({ message: `${recipe.title} was deleted.` }); }}
          onPlan={(recipe) => setPlanning({ recipe, day: pickingFor ?? undefined })}
          onShop={(lines, eyebrow) => setShopping({ lines, eyebrow })}
          recipe={open}
        />
      ) : null}
      {planning ? (
        <PlanMealDialog
          day={planning.day}
          onClose={() => setPlanning(null)}
          onBrowse={planning.recipe ? undefined : (day) => { setPlanning(null); navigate(`/meals/recipes?for=${day}`); }}
          onDone={(message, day) => {
            // Navigation is a transition: close the dialog in the same one, so
            // the recipe doesn't flash open again before the address changes.
            startTransition(() => {
              setPlanning(null);
              // Picked from the browser for a day: back to the week it's on.
              if (pickingFor) {
                const week = weekStart(day);
                navigate(week === weekStart(today) ? "/meals" : `/meals?week=${week}`);
              } else {
                update({ recipe: null });
              }
            });
            toast({ message });
          }}
          recipe={planning.recipe}
          today={today}
        />
      ) : null}
      {shopping ? (
        <ShopDialog
          eyebrow={shopping.eyebrow}
          lines={shopping.lines}
          onClose={() => setShopping(null)}
          onDone={(count) => {
            setShopping(null);
            toast({ message: count ? `Added ${count} ${count === 1 ? "item" : "items"} to the shopping list.` : "Nothing new to add." });
          }}
        />
      ) : null}
    </div>
  );
}

function WeekView({ monday, today, onWeek, onOpen, onPlan, onShop }: {
  monday: string;
  today: string;
  onWeek: (monday: string) => void;
  onOpen: (recipeId: string) => void;
  onPlan: (day: string) => void;
  onShop: (shopping: Shopping) => void;
}) {
  const { entries, recipes, canWrite, removeMeal } = useMeals();
  const { items } = useShopping();
  const units = useUnitSystem();
  const toast = useToast();
  const days = weekDays(monday);
  const range = `${dayLabel(days[0])} – ${dayLabel(days[6])}`;
  // This week, shop for what's still to come.
  const shopDays = days.filter((day) => day >= today);
  const planned = entries.filter((entry) => shopDays.includes(entry.day));
  const withRecipes = planned.filter((entry) => entry.recipeId && recipes.some((recipe) => recipe.id === entry.recipeId));

  const shopWeek = () => {
    const openTitles = items.filter((item) => !item.completed).map((item) => item.title);
    onShop({ lines: shoppingLinesForPlan(entries, recipes, shopDays, openTitles, units), eyebrow: `${withRecipes.length} planned ${withRecipes.length === 1 ? "recipe" : "recipes"} · ${shopDays.length < 7 && shopDays.length ? `${dayLabel(shopDays[0], today)} – ${dayLabel(days[6])}` : range}` });
  };

  const remove = async (entry: MealPlanEntry) => {
    try {
      await removeMeal(entry.id);
    } catch {
      toast({ message: "The meal couldn't be removed. Try again." });
    }
  };

  return (
    <section className="meal-week" aria-label="Meal plan">
      <div className="meal-week-bar">
        <div className="meal-week-nav">
          <button aria-label="Previous week" className="icon-btn" onClick={() => onWeek(addDateDays(monday, -7))} type="button"><ChevronLeft size={20} aria-hidden="true" /></button>
          <strong>{range}</strong>
          <button aria-label="Next week" className="icon-btn" onClick={() => onWeek(addDateDays(monday, 7))} type="button"><ChevronRight size={20} aria-hidden="true" /></button>
          {monday !== weekStart(today) ? <button className="btn btn-ghost" onClick={() => onWeek(weekStart(today))} type="button">This week</button> : null}
        </div>
        <button className="btn btn-secondary" disabled={!withRecipes.length} onClick={shopWeek} type="button">
          <ShoppingBasket size={18} aria-hidden="true" />Shop for this week
        </button>
      </div>
      <ol className="meal-days">
        {days.map((day) => {
          const dayEntries = entriesForDay(entries, day);
          return (
            <li className={`card meal-day${day === today ? " today" : ""}${day < today ? " past" : ""}`} key={day}>
              <div className="meal-day-head">
                <h2>{dayLabel(day, today) === "Today" ? `Today · ${dayLabel(day)}` : dayLabel(day)}</h2>
                <button aria-label={`Add a meal on ${dayLabel(day)}`} className="icon-btn" disabled={!canWrite} onClick={() => onPlan(day)} type="button"><Plus size={18} aria-hidden="true" /></button>
              </div>
              {dayEntries.length ? (
                <ul className="meal-entries">
                  {dayEntries.map((entry) => {
                    // Linked meals show the recipe's current name.
                    const recipe = entry.recipeId ? recipes.find((candidate) => candidate.id === entry.recipeId) : undefined;
                    return (
                    <li key={entry.id}>
                      <span className="meal-label">{mealLabels[entry.meal]}</span>
                      {recipe ? (
                        <button className="meal-title" onClick={() => onOpen(recipe.id)} type="button">{recipe.title}</button>
                      ) : <span className="meal-title">{entry.title}</span>}
                      {entry.servings ? <span className="meal-serves">{entry.servings}</span> : null}
                      <button aria-label={`Remove ${recipe?.title ?? entry.title}`} className="meal-remove" disabled={!canWrite} onClick={() => void remove(entry)} type="button"><X size={16} aria-hidden="true" /></button>
                    </li>
                    );
                  })}
                </ul>
              ) : <p className="meal-empty">Nothing planned</p>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function RecipeBrowser({ onOpen, onNew, pickingFor, onCancelPick }: {
  onOpen: (recipeId: string) => void;
  onNew: () => void;
  /** The day being planned, when browsing to pick a recipe for it. */
  pickingFor: string | null;
  onCancelPick: () => void;
}) {
  const { recipes, canWrite, addStarters } = useMeals();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const tags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const value of recipes.flatMap((recipe) => recipe.tags)) counts.set(value, (counts.get(value) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([value]) => value);
  }, [recipes]);
  const shown = recipes.filter((recipe) => recipeMatches(recipe, query) && (!tag || recipe.tags.includes(tag)));
  const app = recipesUrl();

  const addCollection = async () => {
    setAdding(true);
    setAddError(null);
    try {
      const count = await addStarters();
      toast({ message: `Added ${count} recipes.` });
    } catch {
      setAddError("The starter recipes couldn't be added. Check your connection and try again.");
    } finally {
      setAdding(false);
    }
  };

  const pickBar = pickingFor ? (
    <div className="meal-pick-for" role="status">
      <span>Pick a recipe for <strong>{pickingFor === "Today" || pickingFor === "Tomorrow" ? pickingFor.toLowerCase() : pickingFor}</strong></span>
      <button className="btn btn-ghost" onClick={onCancelPick} type="button">Cancel</button>
    </div>
  ) : null;

  if (!recipes.length) {
    return (<>{pickBar}
      <div className="card meal-recipes-empty">
        <BookOpen size={28} aria-hidden="true" />
        <strong>No recipes yet</strong>
        <p>Start with 91 well-reviewed meal-prep recipes (Austrian, Indian, fish, vegetarian and more), or write your own.</p>
        <div className="meal-recipes-empty-actions">
          <button className="btn" disabled={adding || !canWrite} onClick={() => void addCollection()} type="button">
            <BookOpen size={18} aria-hidden="true" />{adding ? "Adding recipes…" : "Add starter recipes"}
          </button>
          <button className="btn btn-secondary" disabled={!canWrite} onClick={onNew} type="button"><Plus size={18} aria-hidden="true" />New recipe</button>
          {app ? <a className="btn btn-ghost" href={app} rel="noreferrer" target="_blank">Open the Recipes app</a> : null}
        </div>
        {addError ? <p className="settings-error" role="alert">{addError}</p> : null}
      </div>
    </>);
  }

  return (
    <section className="meal-recipes" aria-label="Recipes">
      {pickBar}
      <div className="meal-recipes-bar">
      <label className="meal-search">
        <Search size={18} aria-hidden="true" />
        <input aria-label="Search recipes" onChange={(event) => setQuery(event.target.value)} placeholder="Search by name, tag or ingredient" type="search" value={query} />
      </label>
        {pickingFor ? null : <button className="btn" disabled={!canWrite} onClick={onNew} type="button"><Plus size={18} aria-hidden="true" />New recipe</button>}
      </div>
      <div className="chip-row" role="group" aria-label="Filter recipes">
        {tags.map((value) => (
          <button aria-pressed={tag === value} className="chip" key={value} onClick={() => setTag(tag === value ? null : value)} type="button">{value}</button>
        ))}
      </div>
      <p className="subtle meal-count" role="status">
        {shown.length === recipes.length ? `${recipes.length} ${recipes.length === 1 ? "recipe" : "recipes"}` : shown.length ? `${shown.length} of ${recipes.length} recipes` : "No recipes match."}
      </p>
      <ul className="meal-recipe-grid">
        {shown.map((recipe) => {
          const minutes = totalMinutes(recipe);
          return (
            <li key={recipe.id}>
              <button className="card meal-recipe-card" onClick={() => onOpen(recipe.id)} type="button">
                <RecipePhoto className="meal-recipe-photo" url={recipe.photoUrl} />
                <strong>{recipe.title}</strong>
                <span className="meal-meta">
                  <span><Users size={14} aria-hidden="true" />{recipe.servings}</span>
                  {minutes !== null ? <span><Clock size={14} aria-hidden="true" />{formatMinutes(minutes)}</span> : null}
                  {recipe.freezerFriendly ? <span className="meal-freezer"><Snowflake size={14} aria-hidden="true" />Freezes</span> : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
