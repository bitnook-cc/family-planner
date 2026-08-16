import { describe, expect, it } from "vitest";
import { rememberShoppingItem, SHOPPING_HISTORY_LIMIT } from "./shoppingHistory";

describe("shopping history", () => {
  it("keeps the most recent unique items within the device limit", () => {
    const fullHistory = Array.from(
      { length: SHOPPING_HISTORY_LIMIT },
      (_, index) => `Item ${index}`,
    );

    const withNewest = rememberShoppingItem(fullHistory, "Fresh item");
    const withDuplicate = rememberShoppingItem(withNewest, "item 12");

    expect(withDuplicate).toHaveLength(SHOPPING_HISTORY_LIMIT);
    expect(withDuplicate[0]).toBe("item 12");
    expect(withDuplicate.filter((item) => item.toLocaleLowerCase() === "item 12")).toHaveLength(1);
    expect(withDuplicate).not.toContain(`Item ${SHOPPING_HISTORY_LIMIT - 1}`);
  });
});
