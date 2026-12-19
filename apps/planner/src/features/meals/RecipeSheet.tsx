import { useState } from "react";
import { Link } from "react-router-dom";
import { CalendarPlus, Clock, ExternalLink, Minus, Pencil, Plus, ShoppingBasket, Snowflake, Trash2, Users, X } from "lucide-react";
import { ModalBackdrop, useDialog, useUnitSystem } from "@homebase/ui";
import { formatIngredient, formatMethod, formatMinutes, shoppingLinesFor, unitSystems } from "@homebase/core";
import type { PlannedShoppingLine, Recipe } from "@homebase/core";
import { useShopping } from "../shopping/ShoppingContext";
import { useMeals } from "./MealsContext";
import { RecipePhoto } from "./RecipePhoto";

function siteName(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** A recipe from the household's collection: read it, plan it, shop for it, edit it. */
export function RecipeSheet({ recipe, onClose, onPlan, onShop, onEdit, onRemoved }: {
  recipe: Recipe;
  onClose: () => void;
  onPlan: (recipe: Recipe) => void;
  onShop: (lines: PlannedShoppingLine[], eyebrow: string) => void;
  onEdit: (recipe: Recipe) => void;
  onRemoved: (recipe: Recipe) => void;
}) {
  const { items } = useShopping();
  const { canWrite, removeRecipe } = useMeals();
  const units = useUnitSystem();
  const [servings, setServings] = useState(recipe.servings);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useDialog(onClose, busy);
  const factor = servings / recipe.servings;
  const steps = formatMethod(recipe.method ?? "", factor, units).split(/\r?\n/).map((step) => step.trim()).filter(Boolean);
  const site = recipe.sourceUrl ? siteName(recipe.sourceUrl) : null;

  const shop = () => {
    const openTitles = items.filter((item) => !item.completed).map((item) => item.title);
    onShop(shoppingLinesFor(recipe.ingredients, factor, openTitles, units), `${recipe.title} · ${servings} serves`);
  };

  const remove = async () => {
    if (!confirmingDelete) { setConfirmingDelete(true); return; }
    setBusy(true);
    setError(null);
    try {
      await removeRecipe(recipe.id);
      onRemoved(recipe);
    } catch {
      setError("The recipe couldn't be deleted. Check your connection and try again.");
      setBusy(false);
      setConfirmingDelete(false);
    }
  };

  return (
    <ModalBackdrop>
      <section aria-labelledby="recipe-sheet-title" aria-modal="true" className="event-dialog recipe-sheet" ref={ref} role="dialog">
        <div className="event-dialog-heading">
          <h2 id="recipe-sheet-title">{recipe.title}</h2>
          <button aria-label="Close" disabled={busy} onClick={onClose} type="button"><X size={20} aria-hidden="true" /></button>
        </div>
        <div className="recipe-sheet-body">
          {recipe.photoUrl ? <RecipePhoto className="recipe-sheet-photo" eager url={recipe.photoUrl} /> : null}
          {recipe.summary ? <p className="subtle">{recipe.summary}</p> : null}
          <p className="meal-meta">
            {recipe.prepMinutes !== null ? <span><Clock size={15} aria-hidden="true" />Prep {formatMinutes(recipe.prepMinutes)}</span> : null}
            {recipe.cookMinutes !== null ? <span><Clock size={15} aria-hidden="true" />Cook {formatMinutes(recipe.cookMinutes)}</span> : null}
            {recipe.fridgeDays !== null ? <span>Keeps {recipe.fridgeDays} {recipe.fridgeDays === 1 ? "day" : "days"} in the fridge</span> : null}
            {recipe.freezerFriendly ? <span className="meal-freezer"><Snowflake size={15} aria-hidden="true" />Freezes well</span> : null}
          </p>
          {recipe.tags.length ? <p className="recipe-sheet-tags">{recipe.tags.map((tag) => <span className="badge" key={tag}>{tag}</span>)}</p> : null}
          <div className="recipe-sheet-actions">
            <button className="btn" onClick={() => onPlan(recipe)} type="button"><CalendarPlus size={18} aria-hidden="true" />Add to plan</button>
            <button className="btn btn-secondary" disabled={!recipe.ingredients.length} onClick={shop} type="button"><ShoppingBasket size={18} aria-hidden="true" />Add to shopping</button>
            <button className="btn btn-secondary" disabled={!canWrite || busy} onClick={() => onEdit(recipe)} type="button"><Pencil size={17} aria-hidden="true" />Edit</button>
            <button
              className={`btn btn-danger${confirmingDelete ? " confirming" : ""}`}
              disabled={!canWrite || busy}
              onBlur={() => setConfirmingDelete(false)}
              onClick={() => void remove()}
              type="button"
            >
              <Trash2 size={17} aria-hidden="true" />{busy ? "Deleting…" : confirmingDelete ? "Tap again to delete" : "Delete"}
            </button>
          </div>
          {error ? <p className="settings-error" role="alert">{error}</p> : null}
          <section aria-label="Ingredients" className="recipe-sheet-section">
            <div className="recipe-sheet-section-head">
              <h3>Ingredients</h3>
              <div className="meal-stepper" role="group" aria-label="Servings">
                <button aria-label="Fewer servings" disabled={servings <= 1} onClick={() => setServings((value) => Math.max(1, value - 1))} type="button"><Minus size={16} aria-hidden="true" /></button>
                <span aria-live="polite"><Users size={15} aria-hidden="true" />{servings} serves</span>
                <button aria-label="More servings" disabled={servings >= 100} onClick={() => setServings((value) => Math.min(100, value + 1))} type="button"><Plus size={16} aria-hidden="true" /></button>
              </div>
            </div>
            <Link className="text-link recipe-sheet-units" to="/settings#recipe-units">{unitSystems.find((option) => option.id === units)?.label} units</Link>
            {recipe.ingredients.length ? (
              <ul className="recipe-sheet-ingredients">
                {recipe.ingredients.map((ingredient, index) => <li key={`${ingredient.name}-${index}`}>{formatIngredient(ingredient, factor, units)}</li>)}
              </ul>
            ) : <p className="subtle">No ingredients yet.</p>}
          </section>
          <section aria-label="Method" className="recipe-sheet-section">
            <h3>Method</h3>
            {steps.length ? <ol className="recipe-sheet-steps">{steps.map((step, index) => <li key={index}>{step}</li>)}</ol> : <p className="subtle">No method yet.</p>}
          </section>
          {recipe.sourceUrl ? (
            <a className="text-link recipe-sheet-source" href={recipe.sourceUrl} rel="noreferrer" target="_blank">
              Original recipe{site ? ` on ${site}` : ""}<ExternalLink size={14} aria-hidden="true" />
            </a>
          ) : null}
        </div>
      </section>
    </ModalBackdrop>
  );
}
