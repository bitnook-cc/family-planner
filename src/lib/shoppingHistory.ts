export const SHOPPING_HISTORY_KEY = "family-planner.shopping-history.v2";
export const SHOPPING_HISTORY_LIMIT = 500;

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

function text(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function normaliseItem(item: unknown): ShoppingHistoryItem | null {
  if (!item || typeof item !== "object") return null;
  const candidate = item as Partial<ShoppingHistoryItem>;
  const title = text(candidate.title);
  if (!title) return null;
  return {
    title,
    category: text(candidate.category) ?? "Uncategorised",
    unit: text(candidate.unit),
    note: text(candidate.note),
    quantity: typeof candidate.quantity === "number" && candidate.quantity > 0 ? candidate.quantity : null,
    timesBought: typeof candidate.timesBought === "number" && candidate.timesBought >= 0 ? Math.floor(candidate.timesBought) : 0,
    lastBoughtAt: text(candidate.lastBoughtAt),
  };
}

function cleanItems(items: unknown[]): ShoppingHistoryItem[] {
  const seen = new Set<string>();
  return items
    .map(normaliseItem)
    .filter((item): item is ShoppingHistoryItem => item !== null)
    .filter((item) => {
      const key = normalizeShoppingName(item.title);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, SHOPPING_HISTORY_LIMIT);
}

function storageKey(scope: string) {
  return scope === "demo" ? SHOPPING_HISTORY_KEY : `${SHOPPING_HISTORY_KEY}:${scope}`;
}

export function loadShoppingHistory(scope = "demo"): ShoppingHistoryItem[] {
  try {
    const stored = window.localStorage.getItem(storageKey(scope));
    if (!stored) return [];
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed) ? cleanItems(parsed) : [];
  } catch {
    return [];
  }
}

export function saveShoppingHistory(items: ShoppingHistoryItem[], scope = "demo"): void {
  try {
    window.localStorage.setItem(storageKey(scope), JSON.stringify(cleanItems(items)));
  } catch {
    // Shopping remains usable when private browsing or device policy blocks storage.
  }
}

export function findShoppingHistory(history: ShoppingHistoryItem[], title: string) {
  const key = normalizeShoppingName(title);
  return history.find((item) => normalizeShoppingName(item.title) === key) ?? null;
}

interface BoughtItem {
  title: string;
  category: string;
  unit: string | null;
  note: string | null;
  quantity?: number | null;
}

/**
 * Records a purchase made at `boughtAt` (e.g. the item's `completedAt`).
 */
export function rememberShoppingItem(
  history: ShoppingHistoryItem[],
  item: BoughtItem,
  boughtAt: string = new Date().toISOString(),
): ShoppingHistoryItem[] {
  const title = item.title.trim();
  if (!title) return history;
  const key = normalizeShoppingName(title);
  const existing = findShoppingHistory(history, title);
  // Only purchases newer than the last recorded one count, so re-merging is idempotent.
  if (existing?.lastBoughtAt && existing.lastBoughtAt >= boughtAt) return history;
  const category = item.category.trim() || "Uncategorised";
  const next: ShoppingHistoryItem = {
    title,
    category: category === "Uncategorised" && existing ? existing.category : category,
    unit: item.unit?.trim() || null,
    note: item.note?.trim() || null,
    quantity: item.quantity ?? null,
    timesBought: (existing?.timesBought ?? 0) + 1,
    lastBoughtAt: boughtAt,
  };
  return [next, ...history.filter((candidate) => normalizeShoppingName(candidate.title) !== key)]
    .slice(0, SHOPPING_HISTORY_LIMIT);
}

/** Remembers a user-corrected category for a name (mirrors the server trigger). */
export function rememberShoppingCategory(history: ShoppingHistoryItem[], title: string, category: string) {
  const clean = category.trim();
  if (!title.trim() || !clean || clean === "Uncategorised") return history;
  const existing = findShoppingHistory(history, title);
  if (existing) {
    if (existing.category === clean) return history;
    return history.map((item) => item === existing ? { ...item, category: clean } : item);
  }
  return [...history, {
    title: title.trim(), category: clean, unit: null, note: null, quantity: null, timesBought: 0, lastBoughtAt: null,
  }].slice(-SHOPPING_HISTORY_LIMIT);
}

export interface ServerHistoryRecord {
  displayName: string;
  category: string;
  lastQuantity: number | null;
  lastUnit: string | null;
  lastNote: string | null;
  timesBought: number;
  lastBoughtAt: string | null;
}

/**
 * Server history is authoritative; local entries survive only when they are newer
 * (bought or corrected on this device but not yet synced) or unknown to the server.
 */
export function mergeServerHistory(server: ServerHistoryRecord[], local: ShoppingHistoryItem[]): ShoppingHistoryItem[] {
  const merged = new Map<string, ShoppingHistoryItem>();
  for (const record of server) {
    const item = normaliseItem({
      title: record.displayName,
      category: record.category,
      unit: record.lastUnit,
      note: record.lastNote,
      quantity: record.lastQuantity,
      timesBought: record.timesBought,
      lastBoughtAt: record.lastBoughtAt,
    });
    if (item) merged.set(normalizeShoppingName(item.title), item);
  }
  for (const item of local) {
    const key = normalizeShoppingName(item.title);
    const remote = merged.get(key);
    if (!remote) {
      merged.set(key, item);
    } else if ((item.lastBoughtAt ?? "") > (remote.lastBoughtAt ?? "")) {
      merged.set(key, { ...item, timesBought: Math.max(item.timesBought, remote.timesBought + 1) });
    }
  }
  return cleanItems([...merged.values()]);
}

const dayMs = 24 * 60 * 60 * 1000;

/** Frequency weighted by recency: buying something often and lately ranks it highest. */
export function shoppingHistoryScore(item: ShoppingHistoryItem, now = Date.now()) {
  if (item.timesBought <= 0) return 0;
  const boughtAt = item.lastBoughtAt ? Date.parse(item.lastBoughtAt) : Number.NaN;
  const ageDays = Number.isFinite(boughtAt) ? Math.max(0, (now - boughtAt) / dayMs) : 365;
  return (1 + Math.log2(item.timesBought)) / (1 + ageDays / 14);
}

function matchTier(name: string, query: string) {
  if (name.startsWith(query)) return 0;
  if (name.split(/[\s-]+/).some((word) => word.startsWith(query))) return 1;
  return name.includes(query) ? 2 : -1;
}

/** Suggestions for the add bar: matching names, best match first, then frequency + recency. */
export function rankShoppingSuggestions(
  history: ShoppingHistoryItem[],
  query: string,
  { exclude = new Set<string>(), limit = 6, now = Date.now() }: { exclude?: Set<string>; limit?: number; now?: number } = {},
) {
  const needle = normalizeShoppingName(query);
  if (!needle) return [];
  return history
    .filter((item) => item.timesBought > 0 && !exclude.has(normalizeShoppingName(item.title)))
    .map((item) => ({ item, tier: matchTier(normalizeShoppingName(item.title), needle), score: shoppingHistoryScore(item, now) }))
    .filter(({ tier }) => tier >= 0)
    .sort((left, right) => left.tier - right.tier || right.score - left.score)
    .slice(0, limit)
    .map(({ item }) => item);
}
