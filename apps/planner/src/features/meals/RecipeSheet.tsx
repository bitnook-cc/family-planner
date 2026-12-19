import { useState } from "react";
import { CalendarPlus, Clock, ExternalLink, Minus, Plus, ShoppingBasket, Snowflake, Users, X } from "lucide-react";
import { ModalBackdrop, useDialog } from "@homebase/ui";
import { formatIngredient, formatMethod, formatMinutes, shoppingLinesFor } from "@homebase/core";
import type { PlannedShoppingLine, Recipe } from "@homebase/core";
import { useShopping } from "../shopping/ShoppingContext";
import { RecipePhoto } from "./RecipePhoto";
import { recipesUrl } from "../../lib/appLinks";

/** A recipe from the household's collection: read it, plan it, shop for it. */
export function RecipeSheet({ recipe, onClose, onPlan, onShop }: {
  recipe: Recipe;
  onClose: () => void;
  onPlan: (recipe: Recipe) => void;
  onShop: (lines: PlannedShoppingLine[], eyebrow: string) => void;
}) {
  const ref = useDialog(onClose);
  const { items } = useShopping();
  const [servings, setServings] = useState(recipe.servings);
  const factor = servings / recipe.servings;
  const steps = formatMethod(recipe.method ?? "", factor, "metric").split(/\r?\n/).map((step) => step.trim()).filter(Boolean);
  const edit = recipesUrl(`/recipes/${recipe.id}`);

  const shop = () => {
    const openTitles = items.filter((item) => !item.completed).map((item) => item.title);
    onShop(shoppingLinesFor(recipe.ingredients, factor, openTitles, "metric"), `${recipe.title} · ${servings} serves`);
  };

  return (
    <ModalBackdrop>
      <section aria-labelledby="recipe-sheet-title" aria-modal="true" className="event-dialog recipe-sheet" ref={ref} role="dialog">
        <div className="event-dialog-heading">
          <h2 id="recipe-sheet-title">{recipe.title}</h2>
          <button aria-label="Close" onClick={onClose} type="button"><X size={20} aria-hidden="true" /></button>
        </div>
        <div className="recipe-sheet-body">
          {recipe.photoUrl ? <RecipePhoto className="recipe-sheet-photo" eager url={recipe.photoUrl} /> : null}
          {recipe.summary ? <p className="subtle">{recipe.summary}</p> : null}
          <p className="meal-meta">
            {recipe.prepMinutes !== null ? <span><Clock size={15} aria-hidden="true" />Prep {formatMinutes(recipe.prepMinutes)}</span> : null}
            {recipe.cookMinutes !== null ? <span><Clock size={15} aria-hidden="true" />Cook {formatMinutes(recipe.cookMinutes)}</span> : null}
            {recipe.fridgeDays !== null ? <span>Keeps {recipe.fridgeDays} {recipe.fridgeDays === 1 ? "day" : "days"}</span> : null}
            {recipe.freezerFriendly ? <span className="meal-freezer"><Snowflake size={15} aria-hidden="true" />Freezes</span> : null}
          </p>
          <div className="recipe-sheet-actions">
            <button className="btn" onClick={() => onPlan(recipe)} type="button"><CalendarPlus size={18} aria-hidden="true" />Add to plan</button>
            <button className="btn btn-secondary" disabled={!recipe.ingredients.length} onClick={shop} type="button"><ShoppingBasket size={18} aria-hidden="true" />Add to shopping</button>
            {edit ? <a className="btn btn-ghost" href={edit} rel="noreferrer" target="_blank">Edit in Recipes<ExternalLink size={15} aria-hidden="true" /></a> : null}
          </div>
          <section aria-label="Ingredients" className="recipe-sheet-section">
            <div className="recipe-sheet-section-head">
              <h3>Ingredients</h3>
              <div className="meal-stepper" role="group" aria-label="Servings">
                <button aria-label="Fewer servings" disabled={servings <= 1} onClick={() => setServings((value) => Math.max(1, value - 1))} type="button"><Minus size={16} aria-hidden="true" /></button>
                <span><Users size={15} aria-hidden="true" />{servings} serves</span>
                <button aria-label="More servings" disabled={servings >= 100} onClick={() => setServings((value) => Math.min(100, value + 1))} type="button"><Plus size={16} aria-hidden="true" /></button>
              </div>
            </div>
            <ul className="recipe-sheet-ingredients">
              {recipe.ingredients.map((ingredient, index) => <li key={`${ingredient.name}-${index}`}>{formatIngredient(ingredient, factor, "metric")}</li>)}
            </ul>
          </section>
          {steps.length ? (
            <section aria-label="Method" className="recipe-sheet-section">
              <h3>Method</h3>
              <ol className="recipe-sheet-steps">{steps.map((step, index) => <li key={index}>{step}</li>)}</ol>
            </section>
          ) : null}
          {recipe.sourceUrl ? (
            <a className="text-link recipe-sheet-source" href={recipe.sourceUrl} rel="noreferrer" target="_blank">Original recipe<ExternalLink size={14} aria-hidden="true" /></a>
          ) : null}
        </div>
      </section>
    </ModalBackdrop>
  );
}
