import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { UnitSettings } from "@homebase/ui";

export function SettingsPage() {
  return (
    <div className="recipes-page recipes-settings">
      <Link className="recipes-back" to="/"><ArrowLeft size={18} aria-hidden="true" />All recipes</Link>
      <h1>Settings</h1>
      <section className="card recipe-form-card" aria-labelledby="units-title">
        <div>
          <h2 id="units-title">Units</h2>
          <p className="muted">Ingredient amounts, shopping-list items and oven temperatures are converted to these units. Saved on this device.</p>
        </div>
        <UnitSettings labelledBy="units-title" />
      </section>
    </div>
  );
}
