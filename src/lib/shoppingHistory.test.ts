import { describe, expect, it } from "vitest";
import {
  loadShoppingHistory,
  rememberShoppingItem,
  SHOPPING_HISTORY_KEY,
  SHOPPING_HISTORY_LIMIT,
} from "./shoppingHistory";

describe("shopping history", () => {
  it("keeps the most recent unique items within the device limit", () => {
    const fullHistory = Array.from(
      { length: SHOPPING_HISTORY_LIMIT },
      (_, index) => ({
        title: `Item ${index}`,
        category: "Other",
        unit: null,
        note: null,
      }),
    );

    const withNewest = rememberShoppingItem(fullHistory, {
      title: "Fresh item",
      category: "Produce",
      unit: "kg",
      note: "Ripe",
    });
    const withDuplicate = rememberShoppingItem(withNewest, {
      title: "item 12",
      category: "Pantry",
      unit: "pack",
      note: "Large",
    });

    expect(withDuplicate).toHaveLength(SHOPPING_HISTORY_LIMIT);
    expect(withDuplicate[0]).toEqual({
      title: "item 12",
      category: "Pantry",
      unit: "pack",
      note: "Large",
    });
    expect(withDuplicate.filter((item) => item.title.toLocaleLowerCase() === "item 12")).toHaveLength(1);
    expect(withDuplicate.some((item) => item.title === `Item ${SHOPPING_HISTORY_LIMIT - 1}`)).toBe(false);
  });

  it("migrates legacy name-only history entries", () => {
    window.localStorage.setItem(SHOPPING_HISTORY_KEY, JSON.stringify(["Milk", "Bananas"]));

    expect(loadShoppingHistory()).toEqual([
      { title: "Milk", category: "Uncategorised", unit: null, note: null },
      { title: "Bananas", category: "Uncategorised", unit: null, note: null },
    ]);
  });
});
