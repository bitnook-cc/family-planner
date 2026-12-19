import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { formatIngredient } from "../data/ingredients";
import { convertTemperatures, unitSystems } from "../data/units";
import { setUnitSystem, useUnitSystem } from "../preferences";

const example = [
  { name: "flour", quantity: 1.5, unit: "cups", note: null },
  { name: "butter", quantity: 4, unit: "oz", note: null },
  { name: "milk", quantity: 300, unit: "ml", note: null },
];

export function SettingsPage() {
  const system = useUnitSystem();
  return (
    <div className="recipes-page recipes-settings">
      <Link className="recipes-back" to="/"><ArrowLeft size={18} aria-hidden="true" />All recipes</Link>
      <h1>Settings</h1>
      <section className="card recipe-editor-card" aria-labelledby="units-title">
        <div>
          <h2 id="units-title">Units</h2>
          <p className="muted">Ingredient amounts, shopping-list items and oven temperatures are converted to these units. Saved on this device.</p>
        </div>
        <div className="unit-options" role="radiogroup" aria-labelledby="units-title">
          {unitSystems.map((option) => (
            <label className="unit-option" key={option.id}>
              <input checked={system === option.id} name="units" onChange={() => setUnitSystem(option.id)} type="radio" value={option.id} />
              <span>
                <strong>{option.label}</strong>
                <small>{option.detail}</small>
              </span>
            </label>
          ))}
        </div>
        <div className="unit-example" aria-label="Example" role="group">
          <span className="section-eyebrow">Example</span>
          <ul>
            {example.map((ingredient) => <li key={ingredient.name}>{formatIngredient(ingredient, 1, system)}</li>)}
            <li>{convertTemperatures("Bake at 350°F", system)}</li>
          </ul>
        </div>
        <p className="field-hint">Metric keeps teaspoons and tablespoons. Spoons and cups count as metric measures (1 tsp = 5 ml, 1 tbsp = 15 ml, 1 cup = 250 ml), and cups convert by volume, not weight.</p>
      </section>
    </div>
  );
}
