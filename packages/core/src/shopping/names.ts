/** A remembered shopping item: what the household bought, and how they filed it. */
export interface ShoppingHistoryItem {
  title: string;
  category: string;
  unit: string | null;
  note: string | null;
  quantity: number | null;
  /** Zero means the entry only remembers a corrected category; it is not suggested. */
  timesBought: number;
  lastBoughtAt: string | null;
}

/** Same rule as the SQL `shopping_item_history_key`: trimmed, whitespace collapsed, lower case. */
export function normalizeShoppingName(title: string) {
  return title.trim().replace(/\s+/g, " ").toLowerCase();
}

export function findShoppingHistory(history: ShoppingHistoryItem[], title: string) {
  const key = normalizeShoppingName(title);
  return history.find((item) => normalizeShoppingName(item.title) === key) ?? null;
}
