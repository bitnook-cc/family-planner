import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { RecipeSets } from "@homebase/ui";
import { PageHeader } from "../../components/PageHeader";
import { useMeals } from "./MealsContext";

/** Curated recipe sets to subscribe to, from the Meals tab's Recipes. */
export function RecipeSetsPage() {
  const { recipes, sets, canWrite, refresh } = useMeals();
  return (
    <div className="page meals-page recipe-sets-page">
      <PageHeader title="Recipe sets" />
      <Link className="text-link recipe-edit-back" to="/meals/recipes"><ArrowLeft size={18} aria-hidden="true" />Recipes</Link>
      {sets ? <RecipeSets canWrite={canWrite} onChanged={() => void refresh()} recipes={recipes} source={sets} /> : <p className="subtle" role="status">Loading…</p>}
    </div>
  );
}
