import { NavLink } from "react-router-dom";
import { CalendarPlus, ChevronRight, UtensilsCrossed } from "lucide-react";
import { mealLabels } from "../../integrations/mealPlan";
import { FitList } from "../today/FitList";
import { useMeals } from "./MealsContext";
import { dayLabel, upcomingEntries } from "./mealPlanning";

/** What's planned to eat from today on, on the dashboard. */
export function MealsWidget({ today }: { today: string }) {
  const { entries, recipes, state } = useMeals();
  const upcoming = upcomingEntries(entries, today);
  return (
    <section className="card meals-widget today-meals" aria-labelledby="today-meals-title">
      <div className="card-header">
        <h2 className="card-title" id="today-meals-title"><span className="card-icon" aria-hidden="true"><UtensilsCrossed size={18} /></span>Meals</h2>
        <NavLink className="text-link" to="/meals">Plan<ChevronRight size={16} aria-hidden="true" /></NavLink>
      </div>
      {state === "loading" ? <p className="subtle">Loading…</p> : upcoming.length ? (
        <FitList
          className="meals-widget-list"
          more={(hidden) => <NavLink className="text-link more-link" to="/meals">+{hidden} more<ChevronRight size={16} aria-hidden="true" /></NavLink>}
        >
          {upcoming.flatMap((entry, index) => {
            const rows = [];
            if (index === 0 || upcoming[index - 1].day !== entry.day) {
              rows.push(<p className="meals-widget-day" data-fit-count="0" key={`day-${entry.day}`}>{dayLabel(entry.day, today)}</p>);
            }
            rows.push(
              <NavLink className="meals-widget-row" key={entry.id} to={entry.recipeId ? `/meals?recipe=${entry.recipeId}` : "/meals"}>
                <span className="meals-widget-meal">{mealLabels[entry.meal]}</span>
                <span className="meals-widget-title">{recipes.find((recipe) => recipe.id === entry.recipeId)?.title ?? entry.title}</span>
              </NavLink>,
            );
            return rows;
          })}
        </FitList>
      ) : (
        <NavLink className="meals-widget-empty" to="/meals"><CalendarPlus size={20} aria-hidden="true" />Plan meals</NavLink>
      )}
    </section>
  );
}
