import { useMemo, useState } from "react";
import { Check, X } from "lucide-react";
import { ModalBackdrop, useDialog } from "@homebase/ui";
import { formatIngredient } from "@homebase/core";
import type { PlannedShoppingLine } from "@homebase/core";
import { useShopping } from "../shopping/ShoppingContext";

const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Pick which ingredients go on the shopping list. Things already on the list
 * start unticked, so nothing doubles up.
 */
export function ShopDialog({ eyebrow, lines, onClose, onDone }: {
  eyebrow: string;
  lines: PlannedShoppingLine[];
  onClose: () => void;
  onDone: (count: number) => void;
}) {
  const { createItem, canWrite } = useShopping();
  const initial = useMemo(() => new Set(lines.flatMap((line, index) => (line.onList ? [] : [index]))), [lines]);
  const [picked, setPicked] = useState<Set<number>>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useDialog(onClose, busy);

  // Grouped by aisle, like the shopping list.
  const groups = useMemo(() => {
    const map = new Map<string, number[]>();
    lines.forEach((line, index) => map.set(line.category, [...(map.get(line.category) ?? []), index]));
    return [...map.entries()].sort(([left], [right]) => left.localeCompare(right));
  }, [lines]);
  const allPicked = picked.size === lines.length;

  const toggle = (index: number) => setPicked((current) => {
    const next = new Set(current);
    if (next.has(index)) next.delete(index); else next.add(index);
    return next;
  });

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const chosen = lines.filter((_, index) => picked.has(index));
      for (const line of chosen) {
        await createItem({ title: capitalise(line.title), quantity: line.quantity, unit: line.unit ?? undefined, category: line.category, note: line.note ?? undefined });
      }
      onDone(chosen.length);
    } catch {
      setError("The shopping list couldn't be updated. Try again.");
      setBusy(false);
    }
  };

  return (
    <ModalBackdrop>
      <section aria-labelledby="meal-shop-title" aria-modal="true" className="event-dialog meal-dialog" ref={ref} role="dialog">
        <div className="event-dialog-heading">
          <div>
            <p className="section-eyebrow">{eyebrow}</p>
            <h2 id="meal-shop-title">Add to shopping</h2>
          </div>
          <button aria-label="Close" disabled={busy} onClick={onClose} type="button"><X size={20} aria-hidden="true" /></button>
        </div>
        <form onSubmit={(event) => { event.preventDefault(); void submit(); }}>
          <div className="dialog-body">
            {lines.length ? (
              <>
                <div className="meal-pick-bar">
                  <span>{picked.size} of {lines.length} selected</span>
                  <button className="text-link" onClick={() => setPicked(allPicked ? new Set() : new Set(lines.map((_, index) => index)))} type="button">
                    {allPicked ? "Select none" : "Select all"}
                  </button>
                </div>
                {groups.map(([category, indexes]) => (
                  <section className="meal-pick-group" key={category} aria-labelledby={`meal-pick-${category}`}>
                    <h3 className="group-label" id={`meal-pick-${category}`}>{category}</h3>
                    <ul className="meal-pick-list">
                      {indexes.map((index) => {
                        const line = lines[index];
                        const amount = formatIngredient({ name: "", quantity: line.quantity, unit: line.unit, note: null }).trim();
                        return (
                          <li key={`${line.title}-${line.unit ?? ""}`}>
                            <label className="meal-check inline-check">
                              <input aria-label={[capitalise(line.title), amount, line.onList ? "already on the list" : ""].filter(Boolean).join(", ")} checked={picked.has(index)} className="visually-hidden" onChange={() => toggle(index)} type="checkbox" />
                              <span className="meal-check-box" aria-hidden="true"><Check size={14} strokeWidth={3} /></span>
                              <span className="meal-check-name">{capitalise(line.title)}</span>
                              {line.onList ? <small className="meal-on-list">On the list</small> : null}
                              {amount ? <span className="meal-check-amount">{amount}</span> : null}
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
              </>
            ) : <p className="subtle">No ingredients to add.</p>}
            {error ? <p className="settings-error" role="alert">{error}</p> : null}
          </div>
          <div className="dialog-footer">
            <button className="btn btn-secondary" disabled={busy} onClick={onClose} type="button">Cancel</button>
            <button className="btn" disabled={busy || !canWrite || !picked.size} type="submit">
              {busy ? "Adding…" : `Add ${picked.size} ${picked.size === 1 ? "item" : "items"}`}
            </button>
          </div>
        </form>
      </section>
    </ModalBackdrop>
  );
}
