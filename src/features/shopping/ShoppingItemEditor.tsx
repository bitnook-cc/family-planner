import { useState } from "react";
import type { FormEvent } from "react";
import { Trash2, X } from "lucide-react";
import { ModalBackdrop } from "../dashboard/ModalBackdrop";
import { useShopping } from "./ShoppingContext";
import { shoppingCategories } from "../../integrations/shopping";
import type { ShoppingItem, ShoppingItemInput } from "../../integrations/shopping";
import { useToast } from "../../components/Toast";
import { useDialog } from "../../lib/useDialog";

export function shoppingInputFrom(item: ShoppingItem): ShoppingItemInput {
  return {
    title: item.title,
    quantity: item.quantity,
    unit: item.unit ?? undefined,
    category: item.category,
    note: item.note ?? undefined,
  };
}

export function ShoppingItemEditor({ item, onClose }: { item?: ShoppingItem; onClose: () => void }) {
  const { createItem, updateItem, deleteItem } = useShopping();
  const toast = useToast();
  const [title, setTitle] = useState(item?.title ?? "");
  const [quantity, setQuantity] = useState(item?.quantity?.toString() ?? "");
  const [unit, setUnit] = useState(item?.unit ?? "");
  const [category, setCategory] = useState(item?.category ?? "Uncategorised");
  const [note, setNote] = useState(item?.note ?? "");
  const [saving, setSaving] = useState(false);
  const dialogRef = useDialog(onClose, saving);
  const [error, setError] = useState<string | null>(null);
  const categories = shoppingCategories.includes(category as typeof shoppingCategories[number])
    ? shoppingCategories
    : [category, ...shoppingCategories];

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    setError(null);
    const input: ShoppingItemInput = {
      title,
      quantity: quantity ? Number(quantity) : null,
      unit,
      category,
      note,
    };
    try {
      if (item) await updateItem(item.id, input);
      else await createItem(input);
      onClose();
    } catch {
      setError("The item could not be saved. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!item) return;
    setSaving(true);
    try {
      await deleteItem(item.id);
      onClose();
      toast({ message: `Removed ${item.title}`, actionLabel: "Undo", onAction: () => void createItem(shoppingInputFrom(item)) });
    } catch {
      setError("The item could not be removed.");
      setSaving(false);
    }
  };

  return (
    <ModalBackdrop>
      <section ref={dialogRef} aria-label={item ? "Edit shopping item" : "Create shopping item"} aria-modal="true" className="event-dialog" role="dialog">
        <div className="event-dialog-heading">
          <h2>{item ? "Edit item" : "New item"}</h2>
          <button aria-label="Close shopping item editor" disabled={saving} onClick={onClose} type="button"><X size={20} aria-hidden="true" /></button>
        </div>
        <form onSubmit={(event) => void submit(event)}>
          <div className="dialog-body">
            <label className="field"><span>Item</span><input className="title-input" maxLength={160} placeholder="e.g. Oat milk" required value={title} onChange={(event) => setTitle(event.target.value)} /></label>
            <div className="form-row">
              <label className="field"><span>Quantity (optional)</span><input inputMode="decimal" min="0.001" step="any" type="number" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></label>
              <label className="field"><span>Unit (optional)</span><input list="shopping-units" maxLength={40} value={unit} onChange={(event) => setUnit(event.target.value)} /></label>
            </div>
            <label className="field"><span>Category</span><select value={category} onChange={(event) => setCategory(event.target.value)}>{categories.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
            <datalist id="shopping-units"><option value="g" /><option value="kg" /><option value="ml" /><option value="litres" /><option value="pack" /><option value="bottles" /></datalist>
            <label className="field"><span>Note (optional)</span><textarea maxLength={2000} placeholder="Brand, size, where to find it…" rows={2} value={note} onChange={(event) => setNote(event.target.value)} /></label>
            {error ? <p className="settings-error" role="alert">{error}</p> : null}
          </div>
          <div className="dialog-footer">
            {item ? <button className="btn btn-danger" disabled={saving} onClick={() => void remove()} type="button"><Trash2 size={17} aria-hidden="true" />Remove</button> : null}
            <span className="spacer" />
            <button className="btn btn-secondary" disabled={saving} onClick={onClose} type="button">Cancel</button>
            <button className="btn" disabled={saving || !title.trim()} type="submit">{saving ? "Saving…" : "Save item"}</button>
          </div>
        </form>
      </section>
    </ModalBackdrop>
  );
}
