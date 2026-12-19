import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { RecipeForm } from "@homebase/ui";
import { useRecipes } from "../recipesContext";

export function RecipeEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { recipes, loading, save } = useRecipes();
  const existing = id ? recipes.find((recipe) => recipe.id === id) : undefined;
  if (id && loading) return <p className="recipes-status" role="status">Loading recipe…</p>;
  if (id && !existing) return <div className="recipes-page"><p>This recipe isn't here any more.</p><Link className="btn btn-secondary" to="/">All recipes</Link></div>;
  const back = existing ? `/recipes/${existing.id}` : "/";
  return (
    <div className="recipes-page recipe-editor">
      <Link className="recipes-back" to={back}><ArrowLeft size={18} aria-hidden="true" />{existing ? existing.title : "All recipes"}</Link>
      <h1>{existing ? "Edit recipe" : "New recipe"}</h1>
      <RecipeForm
        existing={existing}
        key={existing?.id ?? "new"}
        onCancel={() => navigate(back)}
        onSave={async (draft) => {
          const saved = await save(draft);
          navigate(`/recipes/${saved.id}`, { replace: true });
        }}
      />
    </div>
  );
}
