import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { ChefHat, CloudOff, ListPlus, Plus, ShoppingBasket } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { useShopping } from "./ShoppingContext";
import { ShoppingItemEditor, shoppingInputFrom } from "./ShoppingItemEditor";
import type { ShoppingItem } from "../../integrations/shopping";
import { PageHeader } from "../../components/PageHeader";
import { CompletionCheck } from "../../components/CompletionCheck";
import { useToast } from "../../components/Toast";
import { useLinger } from "../../lib/useLinger";
import { normalizeShoppingName, rankShoppingSuggestions } from "../../lib/shoppingHistory";
import { recipesUrl } from "../../lib/appLinks";

export function shoppingItemDetail(item: ShoppingItem) {
  const quantity = item.quantity === null
    ? item.unit ?? ""
    : `${new Intl.NumberFormat("en-AU", { maximumFractionDigits: 3 }).format(item.quantity)}${item.unit ? ` ${item.unit}` : ""}`;
  return [quantity, item.note].filter(Boolean).join(" · ");
}

/** Type-to-add field with suggestions from the household's purchase history. */
export function ShoppingAddBar({ compact = false, autoFocus = false }: { compact?: boolean; autoFocus?: boolean }) {
  const { items, history, canWrite, createItem } = useShopping();
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const activeTitles = new Set(items.filter((item) => !item.completed).map((item) => normalizeShoppingName(item.title)));
  const suggestions = rankShoppingSuggestions(history, value, { exclude: activeTitles, limit: compact ? 4 : 6 });

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);
  const showSuggestions = open && suggestions.length > 0;
  const listId = compact ? "dashboard-shopping-suggestions" : "shopping-suggestions";

  const add = async (input: Parameters<typeof createItem>[0]) => {
    setOpen(false);
    setSaving(true);
    setError(null);
    try {
      await createItem(input);
      setValue("");
    } catch {
      setError("The item could not be added.");
    } finally {
      setSaving(false);
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = value.trim();
    if (title) void add({ title });
  };

  return (
    <div className={`shopping-add${compact ? " compact" : ""}`}>
      <form className="add-bar" onSubmit={submit}>
        <Plus size={20} aria-hidden="true" />
        <input
          aria-activedescendant={showSuggestions ? `${listId}-${highlighted}` : undefined}
          aria-autocomplete="list"
          aria-controls={listId}
          aria-expanded={showSuggestions}
          aria-label="New shopping item"
          disabled={!canWrite}
          onBlur={() => setOpen(false)}
          onChange={(event) => {
            setValue(event.target.value);
            setHighlighted(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          ref={inputRef}
          onKeyDown={(event) => {
            if (!showSuggestions) return;
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setHighlighted((current) => (current + 1) % suggestions.length);
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setHighlighted((current) => (current - 1 + suggestions.length) % suggestions.length);
            } else if (event.key === "Enter") {
              event.preventDefault();
              const suggestion = suggestions[highlighted];
              void add({ title: suggestion.title, category: suggestion.category, unit: suggestion.unit ?? undefined, note: suggestion.note ?? undefined });
            } else if (event.key === "Escape") {
              setOpen(false);
            }
          }}
          placeholder="Add an item…"
          role="combobox"
          value={value}
        />
        <button className="btn" disabled={!canWrite || saving || !value.trim()} type="submit">{saving ? "Adding…" : "Add"}</button>
      </form>
      {showSuggestions ? (
        <ul className="suggestions" id={listId} role="listbox">
          {suggestions.map((suggestion, index) => (
            <li key={suggestion.title}>
              <button
                aria-selected={index === highlighted}
                className={index === highlighted ? "highlighted" : undefined}
                disabled={saving}
                id={`${listId}-${index}`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => void add({ title: suggestion.title, category: suggestion.category, unit: suggestion.unit ?? undefined, note: suggestion.note ?? undefined })}
                role="option"
                type="button"
              >
                {suggestion.title}
                <span>{[suggestion.category, suggestion.unit].filter(Boolean).join(" · ")}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {error ? <p className="settings-error" role="alert">{error}</p> : null}
    </div>
  );
}

export function ShoppingRow({
  item,
  onToggle,
  onEdit,
  disabled = false,
}: {
  item: ShoppingItem;
  onToggle: () => void;
  onEdit?: () => void;
  disabled?: boolean;
}) {
  const detail = shoppingItemDetail(item);
  const body = (
    <>
      <span className="row-title">{item.title}</span>
      {detail ? <span className="row-meta">{detail}</span> : null}
    </>
  );
  return (
    <div className={`row${item.completed ? " done" : ""}`}>
      <CompletionCheck completed={item.completed} disabled={disabled} label={item.title} onToggle={onToggle} />
      {onEdit ? (
        <button aria-label={`Edit ${item.title}`} className="row-main" disabled={disabled} onClick={onEdit} type="button">{body}</button>
      ) : <div className="row-main">{body}</div>}
    </div>
  );
}

export function ShoppingPage() {
  const { state, items, error, canWrite, syncStatus, pendingChanges, createItem, deleteItem, toggleItem } = useShopping();
  const [searchParams, setSearchParams] = useSearchParams();
  // Home-screen shortcut: /shopping?add=1 focuses the add bar, then tidies the URL.
  const [focusAdd] = useState(() => searchParams.get("add") === "1");
  useEffect(() => {
    if (searchParams.has("add")) setSearchParams((current) => { current.delete("add"); return current; }, { replace: true });
  }, [searchParams, setSearchParams]);
  const toast = useToast();
  const { hold, isHeld } = useLinger();
  const [editorItem, setEditorItem] = useState<ShoppingItem | null | undefined>();
  const [actionError, setActionError] = useState<string | null>(null);

  const active = items.filter((item) => !item.completed || isHeld(item.id));
  const completed = items
    .filter((item) => item.completed && !isHeld(item.id))
    .sort((left, right) => (right.completedAt ?? "").localeCompare(left.completedAt ?? ""));
  const groups = useMemo(() => {
    const map = new Map<string, ShoppingItem[]>();
    for (const item of active) map.set(item.category, [...(map.get(item.category) ?? []), item]);
    return [...map.entries()].sort(([left], [right]) => left.localeCompare(right));
  }, [active]);
  const toBuy = items.filter((item) => !item.completed).length;

  const toggle = async (item: ShoppingItem) => {
    setActionError(null);
    if (!item.completed) hold(item.id);
    try {
      await toggleItem(item.id);
    } catch {
      setActionError("The shopping list could not be updated.");
    }
  };

  const clearDone = async () => {
    const cleared = [...completed];
    setActionError(null);
    try {
      await Promise.all(cleared.map((item) => deleteItem(item.id)));
      toast({
        message: `Cleared ${cleared.length} ${cleared.length === 1 ? "item" : "items"}`,
        actionLabel: "Undo",
        onAction: () => void Promise.all(cleared.map((item) => createItem(shoppingInputFrom(item)).then(() => undefined))),
      });
    } catch {
      setActionError("Some items could not be cleared.");
    }
  };

  return (
    <div className="page shopping-page">
      <PageHeader
        title="Shopping"
        subtitle={(
          <>
            {toBuy ? `${toBuy} to buy` : "Nothing to buy"}
            {syncStatus === "offline" ? (
              <span className="badge shopping-sync-badge" role="status" title={`${pendingChanges} ${pendingChanges === 1 ? "change" : "changes"} waiting to sync`}>
                <CloudOff size={13} aria-hidden="true" />Saved offline · will sync
              </span>
            ) : null}
          </>
        )}
        actions={(
          <>
            {recipesUrl() ? <a className="btn btn-ghost" href={recipesUrl()!}><ChefHat size={18} aria-hidden="true" />Recipes</a> : null}
            <button className="btn btn-secondary hide-phone" disabled={!canWrite} onClick={() => setEditorItem(null)} type="button"><ListPlus size={18} aria-hidden="true" />Add with details</button>
          </>
        )}
      />
      <div className="shopping-add-sticky"><ShoppingAddBar autoFocus={focusAdd} /></div>
      {error || actionError ? <p className="responsibilities-status" role="status">{actionError ?? error}</p> : null}

      {state === "loading" ? <div className="card"><p className="empty">Loading shopping list…</p></div> : null}
      {state !== "loading" && active.length === 0 ? (
        <div className="card empty">
          <ShoppingBasket size={32} aria-hidden="true" />
          <strong>The list is clear</strong>
          <span>Type above to add something. Items you’ve bought before are suggested.</span>
        </div>
      ) : null}

      <div className="shopping-groups">
        {groups.map(([category, categoryItems]) => (
          <section className="card shopping-group" key={category} aria-labelledby={`category-${category}`}>
            <h3 className="group-label" id={`category-${category}`}>{category}<span aria-hidden="true">{categoryItems.length}</span></h3>
            <div className="list">
              {categoryItems.map((item) => (
                <ShoppingRow disabled={!canWrite} item={item} key={item.id} onEdit={() => setEditorItem(item)} onToggle={() => void toggle(item)} />
              ))}
            </div>
          </section>
        ))}
      </div>

      {completed.length ? (
        <section className="card shopping-done" aria-label="Bought">
          <div className="card-header">
            <h2 className="card-title">Bought <span className="count">{completed.length}</span></h2>
            <button className="btn btn-ghost" disabled={!canWrite} onClick={() => void clearDone()} type="button">Clear</button>
          </div>
          <div className="list">
            {completed.map((item) => (
              <ShoppingRow disabled={!canWrite} item={item} key={item.id} onEdit={() => setEditorItem(item)} onToggle={() => void toggle(item)} />
            ))}
          </div>
        </section>
      ) : null}
      {editorItem !== undefined ? <ShoppingItemEditor item={editorItem ?? undefined} onClose={() => setEditorItem(undefined)} /> : null}
    </div>
  );
}
