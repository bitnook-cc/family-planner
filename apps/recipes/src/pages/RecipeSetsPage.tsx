import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { RecipeSets } from "@homebase/ui";
import { useRecipes } from "../recipesContext";

/** Curated recipe sets to subscribe to. */
export function RecipeSetsPage() {
  const { store, recipes, reload } = useRecipes();
  return (
    <div className="recipes-page">
      <Link className="recipes-back" to="/"><ArrowLeft size={18} aria-hidden="true" />All recipes</Link>
      <div className="recipes-page-head">
        <h1>Recipe sets</h1>
      </div>
      <RecipeSets onChanged={reload} recipes={recipes} source={store.sets} />
    </div>
  );
}
