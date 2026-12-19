import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { RecipeForm } from "@homebase/ui";
import { PageHeader } from "../../components/PageHeader";
import { useMeals } from "./MealsContext";

/** Writing a new recipe, or changing one, in the Meals tab's Recipes. */
export function RecipeEditPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { recipes, state, saveRecipe } = useMeals();
  const existing = id ? recipes.find((recipe) => recipe.id === id) : undefined;
  const back = existing ? `/meals/recipes?recipe=${existing.id}` : "/meals/recipes";

  return (
    <div className="page meals-page recipe-edit-page">
      <PageHeader title={existing ? "Edit recipe" : "New recipe"} />
      <Link className="text-link recipe-edit-back" to={back}><ArrowLeft size={18} aria-hidden="true" />{existing ? existing.title : "Recipes"}</Link>
      {id && state === "loading" ? <p className="subtle" role="status">Loading recipe…</p> : null}
      {id && state !== "loading" && !existing ? (
        <div className="card meal-recipes-empty">
          <p>This recipe isn't here any more.</p>
          <Link className="btn btn-secondary" to="/meals/recipes">All recipes</Link>
        </div>
      ) : null}
      {!id || existing ? (
        <RecipeForm
          existing={existing}
          key={existing?.id ?? "new"}
          onCancel={() => navigate(back)}
          onSave={async (draft) => {
            const saved = await saveRecipe(draft);
            navigate(`/meals/recipes?recipe=${saved.id}`, { replace: true });
          }}
        />
      ) : null}
    </div>
  );
}
