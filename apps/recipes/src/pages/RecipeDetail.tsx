import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Clock, ExternalLink, Minus, Pencil, Plus, ShoppingBasket, Snowflake, Trash2, Users } from "lucide-react";
import { RecipePhoto } from "../RecipePhoto";
import { useRecipes } from "../recipesContext";
import { formatIngredient, formatMethod, formatMinutes } from "../data/ingredients";
import { unitSystems } from "../data/units";
import { useUnitSystem } from "../preferences";
import { AddToShoppingDialog } from "./AddToShoppingDialog";

function siteName(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

export function RecipeDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { recipes, loading, remove } = useRecipes();
  const recipe = recipes.find((candidate) => candidate.id === id);
  const [servings, setServings] = useState<number | null>(null);
  const [shopping, setShopping] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const units = useUnitSystem();

  if (loading) return <p className="recipes-status" role="status">Loading recipe…</p>;
  if (!recipe) {
    return (
      <div className="recipes-page">
        <p>This recipe isn't here any more.</p>
        <Link className="btn btn-secondary" to="/">All recipes</Link>
      </div>
    );
  }

  const cooking = servings ?? recipe.servings;
  const factor = cooking / recipe.servings;
  // Functional update: quick repeated taps each count.
  const step = (delta: number) => setServings((current) => Math.min(100, Math.max(1, (current ?? recipe.servings) + delta)));
  const steps = formatMethod(recipe.method ?? "", factor, units).split(/\r?\n/).map((step) => step.trim()).filter(Boolean);
  const deleteRecipe = async () => {
    if (!confirmingDelete) { setConfirmingDelete(true); return; }
    await remove(recipe.id);
    navigate("/", { replace: true });
  };

  return (
    <article className="recipes-page recipe-detail">
      <Link className="recipes-back" to="/"><ArrowLeft size={18} aria-hidden="true" />All recipes</Link>
      {recipe.photoUrl ? <RecipePhoto className="recipe-detail-photo" eager url={recipe.photoUrl} /> : null}
      <header className="recipe-detail-head">
        <h1>{recipe.title}</h1>
        {recipe.summary ? <p className="muted">{recipe.summary}</p> : null}
        <p className="recipe-meta">
          {recipe.prepMinutes !== null ? <span><Clock size={15} aria-hidden="true" />Prep {formatMinutes(recipe.prepMinutes)}</span> : null}
          {recipe.cookMinutes !== null ? <span><Clock size={15} aria-hidden="true" />Cook {formatMinutes(recipe.cookMinutes)}</span> : null}
          {recipe.fridgeDays !== null ? <span>Keeps {recipe.fridgeDays} {recipe.fridgeDays === 1 ? "day" : "days"} in the fridge</span> : null}
          {recipe.freezerFriendly ? <span className="recipe-freezer"><Snowflake size={15} aria-hidden="true" />Freezes well</span> : null}
        </p>
        {recipe.tags.length ? <p className="recipe-tags">{recipe.tags.map((tag) => <span className="badge" key={tag}>{tag}</span>)}</p> : null}
      </header>

      <div className="recipe-actions">
        <button className="btn" disabled={!recipe.ingredients.length} onClick={() => setShopping(true)} type="button">
          <ShoppingBasket size={18} aria-hidden="true" />Add to shopping
        </button>
        <Link className="btn btn-secondary" to={`/recipes/${recipe.id}/edit`}><Pencil size={17} aria-hidden="true" />Edit</Link>
        <button className={`btn btn-danger${confirmingDelete ? " confirming" : ""}`} onBlur={() => setConfirmingDelete(false)} onClick={() => void deleteRecipe()} type="button">
          <Trash2 size={17} aria-hidden="true" />{confirmingDelete ? "Tap again to delete" : "Delete"}
        </button>
      </div>
      {status ? <p className="recipes-confirmation" role="status">{status}</p> : null}

      <div className="recipe-columns">
        <section className="card" aria-labelledby="ingredients-title">
          <div className="recipe-section-head">
            <h2 id="ingredients-title">Ingredients</h2>
            <div className="servings-stepper" role="group" aria-label="Servings">
              <button aria-label="Fewer servings" className="icon-btn" disabled={cooking <= 1} onClick={() => step(-1)} type="button"><Minus size={16} aria-hidden="true" /></button>
              <span aria-live="polite"><Users size={15} aria-hidden="true" />{cooking} serves</span>
              <button aria-label="More servings" className="icon-btn" disabled={cooking >= 100} onClick={() => step(1)} type="button"><Plus size={16} aria-hidden="true" /></button>
            </div>
          </div>
          <Link className="units-link" to="/settings">{unitSystems.find((option) => option.id === units)?.label} units</Link>
          {recipe.ingredients.length ? (
            <ul className="ingredient-list">
              {recipe.ingredients.map((ingredient, index) => <li key={`${ingredient.name}-${index}`}>{formatIngredient(ingredient, factor, units)}</li>)}
            </ul>
          ) : <p className="muted">No ingredients yet.</p>}
        </section>
        <section className="card" aria-labelledby="method-title">
          <h2 id="method-title">Method</h2>
          {steps.length ? <ol className="method-steps">{steps.map((step, index) => <li key={index}>{step}</li>)}</ol> : <p className="muted">No method yet.</p>}
          {recipe.sourceUrl ? (
            <a className="text-link recipe-source" href={recipe.sourceUrl} rel="noreferrer" target="_blank">Original recipe{siteName(recipe.sourceUrl) ? ` on ${siteName(recipe.sourceUrl)}` : ""}<ExternalLink size={15} aria-hidden="true" /></a>
          ) : null}
        </section>
      </div>

      {shopping ? (
        <AddToShoppingDialog
          factor={factor}
          units={units}
          onClose={() => setShopping(false)}
          onDone={(count) => { setShopping(false); setStatus(count ? `Added ${count} ${count === 1 ? "item" : "items"} to the shopping list.` : "Everything was already on the shopping list."); }}
          recipe={recipe}
          servings={cooking}
        />
      ) : null}
    </article>
  );
}
