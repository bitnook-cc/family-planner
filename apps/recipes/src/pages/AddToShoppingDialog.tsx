import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { ModalBackdrop, useDialog } from "@homebase/ui";
import { useRecipes } from "../recipesContext";
import { formatIngredient, shoppingLinesFor } from "../data/ingredients";
import type { PlannedShoppingLine } from "../data/ingredients";
import type { Recipe } from "../data/types";
import type { UnitSystem } from "../data/units";

/** Pick which of a recipe's ingredients to put on the household shopping list. */
export function AddToShoppingDialog({ recipe, servings, factor, units, onClose, onDone }: {
  recipe: Recipe;
  servings: number;
  factor: number;
  units: UnitSystem;
  onClose: () => void;
  onDone: (count: number) => void;
}) {
  const { store } = useRecipes();
  const [lines, setLines] = useState<PlannedShoppingLine[] | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useDialog(onClose, busy);

  useEffect(() => {
    let active = true;
    const plan = (openTitles: string[]) => {
      if (!active) return;
      const planned = shoppingLinesFor(recipe.ingredients, factor, openTitles, units);
      setLines(planned);
      // Things already on the list start unticked, so nothing doubles up.
      setPicked(new Set(planned.flatMap((line, index) => (line.onList ? [] : [index]))));
    };
    store.openShoppingTitles().then(plan, () => plan([]));
    return () => { active = false; };
  }, [store, recipe, factor, units]);

  const toggle = (index: number) => setPicked((current) => {
    const next = new Set(current);
    if (next.has(index)) next.delete(index); else next.add(index);
    return next;
  });

  const submit = async () => {
    if (!lines) return;
    setBusy(true);
    setError(null);
    try {
      const chosen = lines.filter((_, index) => picked.has(index)).map(({ title, quantity, unit, note, category }) => ({ title, quantity, unit, note, category }));
      await store.addToShopping(chosen);
      onDone(chosen.length);
    } catch {
      setError("The shopping list couldn't be updated. Check your connection and try again.");
      setBusy(false);
    }
  };

  return (
    <ModalBackdrop>
      <section aria-labelledby="add-to-shopping-title" aria-modal="true" className="event-dialog add-to-shopping" ref={ref} role="dialog">
        <div className="event-dialog-heading">
          <div>
            <p className="section-eyebrow">{recipe.title} · {servings} serves</p>
            <h2 id="add-to-shopping-title">Add to shopping</h2>
          </div>
          <button aria-label="Close" disabled={busy} onClick={onClose} type="button"><X size={20} aria-hidden="true" /></button>
        </div>
        <form onSubmit={(event) => { event.preventDefault(); void submit(); }}>
          <div className="dialog-body">
            {!lines ? <p role="status">Checking the shopping list…</p> : (
              <ul className="shopping-pick-list">
                {lines.map((line, index) => (
                  <li key={`${line.title}-${line.unit ?? ""}`}>
                    <label className="inline-check">
                      <input checked={picked.has(index)} onChange={() => toggle(index)} type="checkbox" />
                      <span>{formatIngredient({ name: line.title, quantity: line.quantity, unit: line.unit, note: null })}</span>
                      {line.onList ? <small className="badge">On the list</small> : null}
                    </label>
                  </li>
                ))}
              </ul>
            )}
            {error ? <p className="auth-error" role="alert">{error}</p> : null}
          </div>
          <div className="dialog-footer">
            <button className="btn btn-secondary" disabled={busy} onClick={onClose} type="button">Cancel</button>
            <button className="btn" disabled={busy || !lines || !picked.size} type="submit">
              {busy ? "Adding…" : `Add ${picked.size} ${picked.size === 1 ? "item" : "items"}`}
            </button>
          </div>
        </form>
      </section>
    </ModalBackdrop>
  );
}
