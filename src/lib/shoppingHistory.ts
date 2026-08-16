export const SHOPPING_HISTORY_KEY = "family-planner.shopping-history.v1";
export const SHOPPING_HISTORY_LIMIT = 500;

function cleanItems(items: unknown[]): string[] {
  const seen = new Set<string>();

  return items
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter((item) => {
      const key = item.toLocaleLowerCase();
      if (!item || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, SHOPPING_HISTORY_LIMIT);
}

export function loadShoppingHistory(): string[] {
  try {
    const stored = window.localStorage.getItem(SHOPPING_HISTORY_KEY);
    if (!stored) return [];
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed) ? cleanItems(parsed) : [];
  } catch {
    return [];
  }
}

export function saveShoppingHistory(items: string[]): void {
  try {
    window.localStorage.setItem(SHOPPING_HISTORY_KEY, JSON.stringify(items));
  } catch {
    // Shopping remains usable when private browsing or device policy blocks storage.
  }
}

export function rememberShoppingItem(history: string[], title: string): string[] {
  const cleanTitle = title.trim();
  if (!cleanTitle) return history;

  const key = cleanTitle.toLocaleLowerCase();
  return [
    cleanTitle,
    ...history.filter((item) => item.toLocaleLowerCase() !== key),
  ].slice(0, SHOPPING_HISTORY_LIMIT);
}
