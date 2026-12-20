import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { RecipeSets } from "@homebase/ui";
import { PageHeader } from "../../components/PageHeader";
import { useMeals } from "./MealsContext";

/** Curated recipe sets to subscribe to, from the Meals tab's Recipes; `/:setId` shows one set's recipes. */
export function RecipeSetsPage() {
  const { recipes, sets, canWrite, refresh } = useMeals();
  const { setId } = useParams();
  const navigate = useNavigate();
  return (
    <div className="page meals-page recipe-sets-page">
      <PageHeader title="Recipe sets" />
      {setId
        ? <Link className="text-link recipe-edit-back" to="/meals/recipes/sets"><ArrowLeft size={18} aria-hidden="true" />All sets</Link>
        : <Link className="text-link recipe-edit-back" to="/meals/recipes"><ArrowLeft size={18} aria-hidden="true" />Recipes</Link>}
      {sets ? (
        <RecipeSets
          canWrite={canWrite}
          onChanged={() => void refresh()}
          onOpenRecipe={(id) => navigate(`/meals/recipes?recipe=${encodeURIComponent(id)}`)}
          onOpenSet={(id) => navigate(`/meals/recipes/sets/${encodeURIComponent(id)}`)}
          openSetId={setId ?? null}
          recipes={recipes}
          source={sets}
        />
      ) : <p className="subtle" role="status">Loading…</p>}
    </div>
  );
}
