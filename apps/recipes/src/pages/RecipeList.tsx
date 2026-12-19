import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BookOpen, Clock, Plus, Search, Snowflake, Users } from "lucide-react";
import { RecipePhoto } from "../RecipePhoto";
import { useRecipes } from "../recipesContext";
import { formatMinutes, recipeMatches, totalMinutes } from "@homebase/core";

const freezerFilter = "Freezer-friendly";

export function RecipeList() {
  const { recipes, loading, error, reload, addStarters } = useRecipes();
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<string | null>(null);
  // Most-used tags first, so the useful filters lead the row.
  const tags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const tag of recipes.flatMap((recipe) => recipe.tags)) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([tag]) => tag);
  }, [recipes]);
  const startWithStarters = async () => {
    setAdding(true);
    setAddError(null);
    try {
      await addStarters();
    } catch {
      setAddError("The starter recipes couldn't be added. Check your connection and try again.");
    } finally {
      setAdding(false);
    }
  };
  const shown = recipes.filter((recipe) => recipeMatches(recipe, query)
    && (filter === null || (filter === freezerFilter ? recipe.freezerFriendly : recipe.tags.includes(filter))));

  return (
    <div className="recipes-page">
      <div className="recipes-page-head">
        <h1>Recipes</h1>
        <Link className="btn" to="/recipes/new"><Plus size={18} aria-hidden="true" />New recipe</Link>
      </div>
      <label className="recipes-search">
        <Search size={18} aria-hidden="true" />
        <input aria-label="Search recipes" onChange={(event) => setQuery(event.target.value)} placeholder="Search by name, tag or ingredient" type="search" value={query} />
      </label>
      {recipes.length ? (
        <div className="chip-row" role="group" aria-label="Filter recipes">
          {[freezerFilter, ...tags].map((tag) => (
            <button aria-pressed={filter === tag} className="chip" key={tag} onClick={() => setFilter(filter === tag ? null : tag)} type="button">{tag}</button>
          ))}
        </div>
      ) : null}
      {error ? <p className="auth-error" role="alert">{error} <button className="link-button" onClick={reload} type="button">Try again</button></p> : null}
      {loading ? <p className="recipes-status" role="status">Loading recipes…</p> : null}
      {!loading && !error && !recipes.length ? (
        <div className="empty-state recipes-empty">
          <p>No recipes yet. Add the meals you cook and prep most, or start with our collection of well-reviewed meal-prep recipes and make it your own.</p>
          <button className="btn" disabled={adding} onClick={() => void startWithStarters()} type="button">
            <BookOpen size={18} aria-hidden="true" />{adding ? "Adding recipes…" : "Add starter recipes"}
          </button>
          {addError ? <p className="auth-error" role="alert">{addError}</p> : null}
        </div>
      ) : null}
      {!loading && recipes.length > 0 ? (
        <p className="muted recipes-count" role="status">
          {shown.length === recipes.length ? `${recipes.length} recipes` : shown.length ? `${shown.length} of ${recipes.length} recipes` : "No recipes match."}
        </p>
      ) : null}
      <ul className="recipe-grid">
        {shown.map((recipe) => {
          const minutes = totalMinutes(recipe);
          return (
            <li key={recipe.id}>
              <Link className="card recipe-card" to={`/recipes/${recipe.id}`}>
                <RecipePhoto className="recipe-card-photo" url={recipe.photoUrl} />
                <h2>{recipe.title}</h2>
                {recipe.summary ? <p className="recipe-card-summary">{recipe.summary}</p> : null}
                <p className="recipe-meta">
                  <span><Users size={15} aria-hidden="true" />{recipe.servings} serves</span>
                  {minutes !== null ? <span><Clock size={15} aria-hidden="true" />{formatMinutes(minutes)}</span> : null}
                  {recipe.freezerFriendly ? <span className="recipe-freezer"><Snowflake size={15} aria-hidden="true" />Freezes</span> : null}
                </p>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
