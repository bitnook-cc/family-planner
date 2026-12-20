import { useState } from "react";
import { Link } from "react-router-dom";
import { Clock, Library, Plus, Search, Snowflake, Users } from "lucide-react";
import { RecipePhoto } from "../RecipePhoto";
import { useRecipes } from "../recipesContext";
import { formatMinutes, matchesFilters, noFilters, recipeMatches, totalMinutes } from "@homebase/core";
import type { RecipeFilters } from "@homebase/core";
import { RecipeFilterBar } from "@homebase/ui";

export function RecipeList() {
  const { recipes, loading, error, reload } = useRecipes();
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<RecipeFilters>(noFilters);
  const shown = recipes.filter((recipe) => recipeMatches(recipe, query) && matchesFilters(recipe, filters));

  return (
    <div className="recipes-page">
      <div className="recipes-page-head">
        <h1>Recipes</h1>
        <div className="recipes-page-actions">
          <Link aria-label="Recipe sets" className="btn btn-secondary" to="/sets"><Library size={18} aria-hidden="true" /><span className="recipes-action-label">Sets</span></Link>
          <Link aria-label="New recipe" className="btn" to="/recipes/new"><Plus size={18} aria-hidden="true" /><span className="recipes-action-label">New recipe</span></Link>
        </div>
      </div>
      <label className="recipes-search">
        <Search size={18} aria-hidden="true" />
        <input aria-label="Search recipes" onChange={(event) => setQuery(event.target.value)} placeholder="Search by name, tag or ingredient" type="search" value={query} />
      </label>
      {recipes.length ? <RecipeFilterBar filters={filters} onChange={setFilters} recipes={recipes} /> : null}
      {error ? <p className="auth-error" role="alert">{error} <button className="link-button" onClick={reload} type="button">Try again</button></p> : null}
      {loading ? <p className="recipes-status" role="status">Loading recipes…</p> : null}
      {!loading && !error && !recipes.length ? (
        <div className="empty-state recipes-empty">
          <p>No recipes yet. Add the meals you cook and prep most, or subscribe to a recipe set (meal prep favourites, Austrian classics, one pot and more) and make it your own.</p>
          <Link className="btn" to="/sets"><Library size={18} aria-hidden="true" />Browse recipe sets</Link>
        </div>
      ) : null}
      {!loading && recipes.length > 0 ? (
        <p className="muted recipes-count" role="status">
          {shown.length === recipes.length ? `${recipes.length} ${recipes.length === 1 ? "recipe" : "recipes"}` : shown.length ? `${shown.length} of ${recipes.length} recipes` : "No recipes match."}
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
