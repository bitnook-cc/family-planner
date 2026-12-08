import { useMemo, useState } from "react";
import { CircleCheckBig, Share2, ShoppingBasket } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { PageHeader } from "../../components/PageHeader";
import { useToast } from "../../components/Toast";
import { categoriseShoppingItem } from "./categorise";
import { useShopping } from "./ShoppingContext";
import { shoppingItemDetail } from "./ShoppingPage";
import { parseSharedShoppingText } from "./shareParsing";
import { normalizeShoppingName } from "../../lib/shoppingHistory";

/**
 * PWA Share Target (/share?title=…&text=…&url=…): preview shared text, such as a recipe's
 * ingredients, as a checklist, then add the chosen lines to the shopping list.
 */
export function ShareTarget() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { items, history, canWrite, createItem } = useShopping();
  const lines = useMemo(
    () => parseSharedShoppingText({ title: params.get("title"), text: params.get("text") }),
    [params],
  );
  // Lines already on the list start unticked, so sharing a recipe doesn't double up.
  const [onList] = useState(() => new Set(items.filter((item) => !item.completed).map((item) => normalizeShoppingName(item.title))));
  const [skipped, setSkipped] = useState<Set<number>>(() => new Set(
    lines.flatMap((line, index) => onList.has(normalizeShoppingName(line.title)) ? [index] : []),
  ));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosen = lines.filter((_, index) => !skipped.has(index));

  const toggle = (index: number) => setSkipped((current) => {
    const next = new Set(current);
    if (next.has(index)) next.delete(index);
    else next.add(index);
    return next;
  });

  const add = async () => {
    setSaving(true);
    setError(null);
    try {
      for (const line of chosen) {
        await createItem({ title: line.title, quantity: line.quantity, unit: line.unit ?? undefined, note: line.note ?? undefined });
      }
      toast({ message: `Added ${chosen.length} ${chosen.length === 1 ? "item" : "items"} to shopping` });
      navigate("/shopping", { replace: true });
    } catch {
      setError("Some items could not be added.");
      setSaving(false);
    }
  };

  const single = lines.length === 1 ? lines[0] : null;
  const label = `Add ${chosen.length} ${chosen.length === 1 ? "item" : "items"} to shopping`;

  return (
    <div className="page share-page">
      <PageHeader title="Shared with Homebase" subtitle="Add to shopping" />
      {lines.length === 0 ? (
        <div className="card empty">
          <Share2 size={32} aria-hidden="true" />
          <strong>Nothing to add</strong>
          <span>Share a list or a recipe’s ingredients to add them to shopping.</span>
          <button className="btn btn-secondary" onClick={() => navigate("/shopping", { replace: true })} type="button">Open shopping</button>
        </div>
      ) : (
        <section className="card share-card" aria-label="Shared items">
          <div className="list">
            {lines.map((line, index) => {
              const detail = shoppingItemDetail({
                id: "", title: line.title, quantity: line.quantity, unit: line.unit, note: line.note,
                category: "", completed: false, completedAt: null, createdAt: "",
              });
              const category = categoriseShoppingItem(line.title, history);
              return (
                <label className={`row share-row${skipped.has(index) ? " skipped" : ""}`} key={`${index}-${line.title}`}>
                  <input checked={!skipped.has(index)} disabled={saving} onChange={() => toggle(index)} type="checkbox" />
                  <span className="row-main">
                    <span className="row-title">{line.title}</span>
                    <span className="row-meta">{[
                      onList.has(normalizeShoppingName(line.title)) ? "Already on the list" : null,
                      detail,
                      category === "Uncategorised" ? null : category,
                    ].filter(Boolean).join(" · ")}</span>
                  </span>
                </label>
              );
            })}
          </div>
          {error ? <p className="settings-error" role="alert">{error}</p> : null}
          <div className="share-actions">
            {single ? (
              <button
                className="btn btn-secondary"
                disabled={saving}
                onClick={() => navigate(`/tasks?new=1&title=${encodeURIComponent(single.title)}`, { replace: true })}
                type="button"
              >
                <CircleCheckBig size={18} aria-hidden="true" />Add as task
              </button>
            ) : null}
            <span className="spacer" />
            <button className="btn btn-ghost" disabled={saving} onClick={() => navigate("/shopping", { replace: true })} type="button">Cancel</button>
            <button className="btn share-add" disabled={!canWrite || saving || chosen.length === 0} onClick={() => void add()} type="button">
              <ShoppingBasket size={18} aria-hidden="true" />{saving ? "Adding…" : label}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
