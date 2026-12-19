import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { BookOpen, ChevronLeft, ChevronRight, Clock, Plus, Search, ShoppingBasket, Snowflake, Users, X } from "lucide-react";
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

export function MealsPage() {
  const { household } = useHousehold();
  const { recipes, state, error } = useMeals();
  const toast = useToast();
  const timezone = household?.timezone ?? "Australia/Sydney";
  const today = zonedParts(useNow(), timezone).date;
  const [params, setParams] = useSearchParams();
  const view = params.get("view") === "recipes" ? "recipes" : "week";
  const monday = weekStart(params.get("week") ?? today);
  const open = recipes.find((recipe) => recipe.id === params.get("recipe")) ?? null;
  const [planning, setPlanning] = useState<Planning | null>(null);
  const [shopping, setShopping] = useState<Shopping | null>(null);

  const update = (changes: Record<string, string | null>) => setParams((current) => {
    const next = new URLSearchParams(current);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key); else next.set(key, value);
    }
    return next;
  });

  return (
    <div className="page meals-page">
      <PageHeader
        actions={(
          <div className="segmented" role="group" aria-label="Meals view">
            <button aria-pressed={view === "week"} onClick={() => update({ view: null })} type="button">Week</button>
            <button aria-pressed={view === "recipes"} onClick={() => update({ view: "recipes" })} type="button">Recipes</button>
          </div>
        )}
        title="Meals"
      />
      {error ? <p className="settings-error" role="alert">{error}</p> : null}
      {state === "loading" ? <p className="subtle" role="status">Loading meals…</p> : null}
      {state !== "loading" && view === "week" ? (
        <WeekView
          monday={monday}
          onOpen={(id) => update({ recipe: id })}
          onPlan={(day) => setPlanning({ day })}
          onShop={setShopping}
          onWeek={(week) => update({ week: week === weekStart(today) ? null : week })}
          today={today}
        />
      ) : null}
      {state !== "loading" && view === "recipes" ? <RecipeBrowser onOpen={(id) => update({ recipe: id })} /> : null}
      {open && !planning && !shopping ? (
        <RecipeSheet
          onClose={() => update({ recipe: null })}
          onPlan={(recipe) => setPlanning({ recipe })}
          onShop={(lines, eyebrow) => setShopping({ lines, eyebrow })}
          recipe={open}
        />
      ) : null}
      {planning ? (
        <PlanMealDialog
          day={planning.day}
          onClose={() => setPlanning(null)}
          onDone={(message) => { setPlanning(null); update({ recipe: null }); toast({ message }); }}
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
  const toast = useToast();
  const days = weekDays(monday);
  const range = `${dayLabel(days[0])} – ${dayLabel(days[6])}`;
  // This week, shop for what's still to come.
  const shopDays = days.filter((day) => day >= today);
  const planned = entries.filter((entry) => shopDays.includes(entry.day));
  const withRecipes = planned.filter((entry) => entry.recipeId && recipes.some((recipe) => recipe.id === entry.recipeId));

  const shopWeek = () => {
    const openTitles = items.filter((item) => !item.completed).map((item) => item.title);
    onShop({ lines: shoppingLinesForPlan(entries, recipes, shopDays, openTitles), eyebrow: `${withRecipes.length} planned ${withRecipes.length === 1 ? "recipe" : "recipes"} · ${shopDays.length < 7 && shopDays.length ? `${dayLabel(shopDays[0], today)} – ${dayLabel(days[6])}` : range}` });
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
                  {dayEntries.map((entry) => (
                    <li key={entry.id}>
                      <span className="meal-label">{mealLabels[entry.meal]}</span>
                      {entry.recipeId && recipes.some((recipe) => recipe.id === entry.recipeId) ? (
                        <button className="meal-title" onClick={() => onOpen(entry.recipeId!)} type="button">{entry.title}</button>
                      ) : <span className="meal-title">{entry.title}</span>}
                      {entry.servings ? <span className="meal-serves">{entry.servings}</span> : null}
                      <button aria-label={`Remove ${entry.title}`} className="meal-remove" disabled={!canWrite} onClick={() => void remove(entry)} type="button"><X size={16} aria-hidden="true" /></button>
                    </li>
                  ))}
                </ul>
              ) : <p className="meal-empty">Nothing planned</p>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function RecipeBrowser({ onOpen }: { onOpen: (recipeId: string) => void }) {
  const { recipes } = useMeals();
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const tags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const value of recipes.flatMap((recipe) => recipe.tags)) counts.set(value, (counts.get(value) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([value]) => value);
  }, [recipes]);
  const shown = recipes.filter((recipe) => recipeMatches(recipe, query) && (!tag || recipe.tags.includes(tag)));
  const app = recipesUrl();

  if (!recipes.length) {
    return (
      <div className="card meal-recipes-empty">
        <BookOpen size={28} aria-hidden="true" />
        <p>No recipes yet. Add your own in the Recipes app, or start with its collection of well-reviewed meal-prep recipes.</p>
        {app ? <a className="btn" href={app} rel="noreferrer" target="_blank">Open Recipes</a> : null}
      </div>
    );
  }

  return (
    <section className="meal-recipes" aria-label="Recipes">
      <label className="meal-search">
        <Search size={18} aria-hidden="true" />
        <input aria-label="Search recipes" onChange={(event) => setQuery(event.target.value)} placeholder="Search by name, tag or ingredient" type="search" value={query} />
      </label>
      <div className="chip-row" role="group" aria-label="Filter recipes">
        {tags.map((value) => (
          <button aria-pressed={tag === value} className="chip" key={value} onClick={() => setTag(tag === value ? null : value)} type="button">{value}</button>
        ))}
      </div>
      <p className="subtle meal-count" role="status">
        {shown.length === recipes.length ? `${recipes.length} recipes` : shown.length ? `${shown.length} of ${recipes.length} recipes` : "No recipes match."}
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
