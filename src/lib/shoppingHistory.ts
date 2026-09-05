export const SHOPPING_HISTORY_KEY = "family-planner.shopping-history.v1";
export const SHOPPING_HISTORY_LIMIT = 500;

export interface ShoppingHistoryItem {
  title: string;
  category: string;
  unit: string | null;
  note: string | null;
}

function normaliseItem(item: unknown): ShoppingHistoryItem | null {
  if (typeof item === "string") {
    const title = item.trim();
    return title ? { title, category: "Uncategorised", unit: null, note: null } : null;
  }
  if (!item || typeof item !== "object") return null;
  const candidate = item as Partial<ShoppingHistoryItem>;
  const title = typeof candidate.title === "string" ? candidate.title.trim() : "";
  if (!title) return null;
  return {
    title,
    category: typeof candidate.category === "string" && candidate.category.trim()
      ? candidate.category.trim()
      : "Uncategorised",
    unit: typeof candidate.unit === "string" && candidate.unit.trim() ? candidate.unit.trim() : null,
    note: typeof candidate.note === "string" && candidate.note.trim() ? candidate.note.trim() : null,
  };
}

function cleanItems(items: unknown[]): ShoppingHistoryItem[] {
  const seen = new Set<string>();

  return items
    .map(normaliseItem)
    .filter((item): item is ShoppingHistoryItem => item !== null)
    .filter((item) => {
      const key = item.title.toLocaleLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, SHOPPING_HISTORY_LIMIT);
}

export function loadShoppingHistory(scope = "demo"): ShoppingHistoryItem[] {
  try {
    const stored = window.localStorage.getItem(scope === "demo" ? SHOPPING_HISTORY_KEY : `${SHOPPING_HISTORY_KEY}:${scope}`);
    if (!stored) return [];
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed) ? cleanItems(parsed) : [];
  } catch {
    return [];
  }
}

export function saveShoppingHistory(items: ShoppingHistoryItem[], scope = "demo"): void {
  try {
    window.localStorage.setItem(scope === "demo" ? SHOPPING_HISTORY_KEY : `${SHOPPING_HISTORY_KEY}:${scope}`, JSON.stringify(cleanItems(items)));
  } catch {
    // Shopping remains usable when private browsing or device policy blocks storage.
  }
}

export function rememberShoppingItem(
  history: ShoppingHistoryItem[],
  item: ShoppingHistoryItem,
): ShoppingHistoryItem[] {
  const cleanItem = normaliseItem(item);
  if (!cleanItem) return history;

  const key = cleanItem.title.toLocaleLowerCase();
  return [
    cleanItem,
    ...history.filter((candidate) => candidate.title.toLocaleLowerCase() !== key),
  ].slice(0, SHOPPING_HISTORY_LIMIT);
}
