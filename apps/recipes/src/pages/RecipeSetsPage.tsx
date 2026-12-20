import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { RecipeSets } from "@homebase/ui";
import { useRecipes } from "../recipesContext";

/** Curated recipe sets to subscribe to; `/sets/:setId` shows one set's recipes. */
export function RecipeSetsPage() {
  const { store, recipes, reload } = useRecipes();
  const { setId } = useParams();
  const navigate = useNavigate();
  return (
    <div className="recipes-page">
      {setId
        ? <Link className="recipes-back" to="/sets"><ArrowLeft size={18} aria-hidden="true" />All sets</Link>
        : <Link className="recipes-back" to="/"><ArrowLeft size={18} aria-hidden="true" />All recipes</Link>}
      <div className="recipes-page-head">
        <h1>Recipe sets</h1>
      </div>
      <RecipeSets
        onChanged={reload}
        onOpenRecipe={(id) => navigate(`/recipes/${encodeURIComponent(id)}`)}
        onOpenSet={(id) => navigate(`/sets/${encodeURIComponent(id)}`)}
        openSetId={setId ?? null}
        recipes={recipes}
        source={store.sets}
      />
    </div>
  );
}
