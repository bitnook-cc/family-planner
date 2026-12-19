import { convertTemperatures, formatIngredient, unitSystems } from "@homebase/core";
import { setUnitSystem, useUnitSystem } from "./units";

const example = [
  { name: "flour", quantity: 1.5, unit: "cups", note: null },
  { name: "butter", quantity: 4, unit: "oz", note: null },
  { name: "milk", quantity: 300, unit: "ml", note: null },
];

/** Picks the units recipes are shown in, with a live example. */
export function UnitSettings({ labelledBy }: { labelledBy: string }) {
  const system = useUnitSystem();
  return (
    <div className="unit-settings">
      <div className="unit-options" role="radiogroup" aria-labelledby={labelledBy}>
        {unitSystems.map((option) => (
          <label className="unit-option inline-check" key={option.id}>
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
    </div>
  );
}
