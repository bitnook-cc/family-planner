import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useRecipes } from "../recipesContext";
import { formatIngredient, ingredientsToText, parseIngredients } from "../data/ingredients";
import type { Recipe, RecipeDraft } from "../data/types";

function optionalNumber(value: string, max: number) {
  if (!value.trim()) return null;
  const number = Math.round(Number(value));
  return Number.isFinite(number) && number >= 0 && number <= max ? number : null;
}

function initialForm(recipe?: Recipe) {
  return {
    title: recipe?.title ?? "",
    summary: recipe?.summary ?? "",
    servings: String(recipe?.servings ?? 4),
    prepMinutes: recipe?.prepMinutes?.toString() ?? "",
    cookMinutes: recipe?.cookMinutes?.toString() ?? "",
    fridgeDays: recipe?.fridgeDays?.toString() ?? "",
    freezerFriendly: recipe?.freezerFriendly ?? false,
    ingredients: recipe ? ingredientsToText(recipe.ingredients) : "",
    method: recipe?.method ?? "",
    tags: recipe?.tags.join(", ") ?? "",
    sourceUrl: recipe?.sourceUrl ?? "",
    photoUrl: recipe?.photoUrl ?? "",
  };
}

export function RecipeEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { recipes, loading, save } = useRecipes();
  const existing = id ? recipes.find((recipe) => recipe.id === id) : undefined;
  if (id && loading) return <p className="recipes-status" role="status">Loading recipe…</p>;
  if (id && !existing) return <div className="recipes-page"><p>This recipe isn't here any more.</p><Link className="btn btn-secondary" to="/">All recipes</Link></div>;
  // Keyed so switching recipes starts a fresh form.
  return <EditorForm key={existing?.id ?? "new"} existing={existing} onSaved={(saved) => navigate(`/recipes/${saved.id}`, { replace: true })} save={save} />;
}

function EditorForm({ existing, save, onSaved }: { existing?: Recipe; save: (draft: RecipeDraft) => Promise<Recipe>; onSaved: (recipe: Recipe) => void }) {
  const [form, setForm] = useState(() => initialForm(existing));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ingredients = parseIngredients(form.ingredients);
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((current) => ({ ...current, [key]: value }));
  const back = existing ? `/recipes/${existing.id}` : "/";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const title = form.title.trim();
    if (!title) { setError("Give the recipe a name."); return; }
    const sourceUrl = form.sourceUrl.trim();
    if (sourceUrl && !/^https?:\/\//i.test(sourceUrl)) { setError("The source link should start with https://"); return; }
    const photoUrl = form.photoUrl.trim();
    if (photoUrl && !/^https:\/\//i.test(photoUrl)) { setError("The photo link should start with https://"); return; }
    setBusy(true);
    setError(null);
    try {
      const saved = await save({
        id: existing?.id,
        title: title.slice(0, 160),
        summary: form.summary.trim() || null,
        servings: Math.min(100, Math.max(1, optionalNumber(form.servings, 100) ?? 4)),
        prepMinutes: optionalNumber(form.prepMinutes, 1440),
        cookMinutes: optionalNumber(form.cookMinutes, 1440),
        fridgeDays: optionalNumber(form.fridgeDays, 30),
        freezerFriendly: form.freezerFriendly,
        ingredients,
        method: form.method.trim() || null,
        tags: [...new Set(form.tags.split(",").map((tag) => tag.trim().toLowerCase()).filter(Boolean))].slice(0, 20),
        sourceUrl: sourceUrl || null,
        photoUrl: photoUrl || null,
      });
      onSaved(saved);
    } catch {
      setError("The recipe couldn't be saved. Check your connection and try again.");
      setBusy(false);
    }
  };

  return (
    <form className="recipes-page recipe-editor" onSubmit={(event) => void submit(event)}>
      <Link className="recipes-back" to={back}><ArrowLeft size={18} aria-hidden="true" />{existing ? existing.title : "All recipes"}</Link>
      <h1>{existing ? "Edit recipe" : "New recipe"}</h1>
      <div className="card recipe-editor-card">
        <label className="field">Name
          <input autoFocus maxLength={160} onChange={(event) => set("title", event.target.value)} required value={form.title} />
        </label>
        <label className="field">Short description
          <input maxLength={2000} onChange={(event) => set("summary", event.target.value)} placeholder="Optional" value={form.summary} />
        </label>
        <div className="form-row">
          <label className="field">Serves
            <input inputMode="numeric" max={100} min={1} onChange={(event) => set("servings", event.target.value)} type="number" value={form.servings} />
          </label>
          <label className="field">Prep (min)
            <input inputMode="numeric" max={1440} min={0} onChange={(event) => set("prepMinutes", event.target.value)} type="number" value={form.prepMinutes} />
          </label>
          <label className="field">Cook (min)
            <input inputMode="numeric" max={1440} min={0} onChange={(event) => set("cookMinutes", event.target.value)} type="number" value={form.cookMinutes} />
          </label>
        </div>
        <fieldset>
          <legend>Meal prep</legend>
          <div className="form-row">
            <label className="field">Keeps in the fridge (days)
              <input inputMode="numeric" max={30} min={0} onChange={(event) => set("fridgeDays", event.target.value)} type="number" value={form.fridgeDays} />
            </label>
            <label className="inline-check recipe-freezer-check">
              <input checked={form.freezerFriendly} onChange={(event) => set("freezerFriendly", event.target.checked)} type="checkbox" />
              Freezes well
            </label>
          </div>
        </fieldset>
      </div>

      <div className="card recipe-editor-card">
        <label className="field">Ingredients
          <textarea onChange={(event) => set("ingredients", event.target.value)} placeholder={"One per line, e.g.\n500g beef mince\n1 onion, diced\nsalt"} rows={8} value={form.ingredients} />
          <span className="field-hint">One per line. Amounts and units are read automatically, so the shopping list and serving sizes work.</span>
        </label>
        {ingredients.length ? (
          <details className="ingredient-preview">
            <summary>{ingredients.length} {ingredients.length === 1 ? "ingredient" : "ingredients"} recognised</summary>
            <ul>{ingredients.map((ingredient, index) => <li key={index}>{formatIngredient(ingredient)}</li>)}</ul>
          </details>
        ) : null}
        <label className="field">Method
          <textarea aria-describedby="method-hint" onChange={(event) => set("method", event.target.value)} placeholder="One step per line" rows={8} value={form.method} />
        </label>
        <p className="field-hint" id="method-hint">One step per line. Put amounts in braces, like {"{2 tbsp}"} or {"{250 ml}"}, and they follow the servings and your units.</p>
      </div>

      <div className="card recipe-editor-card">
        <label className="field">Tags
          <input onChange={(event) => set("tags", event.target.value)} placeholder="dinner, batch, vegetarian" value={form.tags} />
        </label>
        <label className="field">Source link
          <input inputMode="url" onChange={(event) => set("sourceUrl", event.target.value)} placeholder="https://…" type="url" value={form.sourceUrl} />
        </label>
        <label className="field">Photo link
          <input aria-describedby="photo-hint" inputMode="url" onChange={(event) => set("photoUrl", event.target.value)} placeholder="https://…/photo.jpg" type="url" value={form.photoUrl} />
        </label>
        <p className="field-hint" id="photo-hint">The address of a photo of the dish. On most recipe sites: right-click the photo and copy the image address.</p>
      </div>

      {error ? <p className="auth-error" role="alert">{error}</p> : null}
      <div className="recipe-editor-actions">
        <Link className="btn btn-secondary" to={back}>Cancel</Link>
        <button className="btn" disabled={busy} type="submit">{busy ? "Saving…" : "Save recipe"}</button>
      </div>
    </form>
  );
}
