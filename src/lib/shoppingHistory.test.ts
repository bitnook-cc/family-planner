import { describe, expect, it } from "vitest";
import {
  loadShoppingHistory,
  mergeServerHistory,
  rankShoppingSuggestions,
  rememberShoppingCategory,
  rememberShoppingItem,
  SHOPPING_HISTORY_LIMIT,
} from "./shoppingHistory";
import type { ShoppingHistoryItem } from "./shoppingHistory";

function entry(title: string, overrides: Partial<ShoppingHistoryItem> = {}): ShoppingHistoryItem {
  return { title, category: "Other", unit: null, note: null, quantity: null, timesBought: 1, lastBoughtAt: "2026-12-01T00:00:00.000Z", ...overrides };
}

describe("shopping history", () => {
  it("keeps the most recent unique items within the device limit", () => {
    const fullHistory = Array.from({ length: SHOPPING_HISTORY_LIMIT }, (_, index) => entry(`Item ${index}`));

    const withNewest = rememberShoppingItem(fullHistory, { title: "Fresh item", category: "Produce", unit: "kg", note: "Ripe" }, "2026-12-08T00:00:00.000Z");
    const withDuplicate = rememberShoppingItem(withNewest, { title: "item 12", category: "Pantry", unit: "pack", note: "Large" }, "2026-12-08T01:00:00.000Z");

    expect(withDuplicate).toHaveLength(SHOPPING_HISTORY_LIMIT);
    expect(withDuplicate[0]).toEqual(entry("item 12", { category: "Pantry", unit: "pack", note: "Large", timesBought: 2, lastBoughtAt: "2026-12-08T01:00:00.000Z" }));
    expect(withDuplicate.filter((item) => item.title.toLocaleLowerCase() === "item 12")).toHaveLength(1);
    expect(withDuplicate.some((item) => item.title === `Item ${SHOPPING_HISTORY_LIMIT - 1}`)).toBe(false);
  });

  it("counts a purchase once however often it is re-merged", () => {
    const once = rememberShoppingItem([], { title: "Milk", category: "Dairy", unit: null, note: null }, "2026-12-08T00:00:00.000Z");
    const again = rememberShoppingItem(once, { title: "milk", category: "Dairy", unit: null, note: null }, "2026-12-08T00:00:00.000Z");
    const older = rememberShoppingItem(again, { title: "Milk", category: "Dairy", unit: null, note: null }, "2026-12-01T00:00:00.000Z");
    expect(older).toEqual(once);
    expect(once[0].timesBought).toBe(1);
  });

  it("ignores unreadable stored history", () => {
    window.localStorage.setItem("family-planner.shopping-history.v2", "not json");
    expect(loadShoppingHistory()).toEqual([]);
  });

  it("ranks prefix matches first, then frequency and recency, excluding items on the list", () => {
    const now = Date.parse("2026-12-08T00:00:00.000Z");
    const history = [
      entry("Almond milk", { timesBought: 20, lastBoughtAt: "2026-12-07T00:00:00.000Z" }),
      entry("Milk", { timesBought: 2, lastBoughtAt: "2026-10-01T00:00:00.000Z" }),
      entry("Milo", { timesBought: 10, lastBoughtAt: "2026-12-06T00:00:00.000Z" }),
      entry("Mince", { timesBought: 1, lastBoughtAt: "2026-12-07T00:00:00.000Z" }),
      entry("Mint", { timesBought: 0, lastBoughtAt: null }),
    ];
    expect(rankShoppingSuggestions(history, "mi", { now }).map((item) => item.title)).toEqual(["Milo", "Mince", "Milk", "Almond milk"]);
    expect(rankShoppingSuggestions(history, "mi", { now, exclude: new Set(["milo"]) }).map((item) => item.title)).toEqual(["Mince", "Milk", "Almond milk"]);
    expect(rankShoppingSuggestions(history, "  ", { now })).toEqual([]);
  });

  it("merges household history with newer purchases made on this device", () => {
    const local = [
      entry("Bread", { timesBought: 3, lastBoughtAt: "2026-12-08T09:00:00.000Z" }),
      entry("Eggs", { timesBought: 9, lastBoughtAt: "2026-11-01T00:00:00.000Z" }),
    ];
    const merged = mergeServerHistory([
      { displayName: "Bread", category: "Bakery", lastQuantity: null, lastUnit: null, lastNote: null, timesBought: 5, lastBoughtAt: "2026-12-01T00:00:00.000Z" },
      { displayName: "Eggs", category: "Dairy", lastQuantity: 12, lastUnit: null, lastNote: null, timesBought: 4, lastBoughtAt: "2026-12-02T00:00:00.000Z" },
    ], local);
    expect(merged.find((item) => item.title === "Bread")).toMatchObject({ timesBought: 6, lastBoughtAt: "2026-12-08T09:00:00.000Z" });
    expect(merged.find((item) => item.title === "Eggs")).toMatchObject({ category: "Dairy", timesBought: 4, quantity: 12 });
  });

  it("remembers a corrected category without suggesting the item", () => {
    const history = rememberShoppingCategory([], "Oat milk", "Drinks");
    expect(history).toEqual([entry("Oat milk", { category: "Drinks", timesBought: 0, lastBoughtAt: null })]);
    expect(rankShoppingSuggestions(history, "oat")).toEqual([]);
  });
});
