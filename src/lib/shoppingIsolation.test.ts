import { expect, it } from "vitest";
import { loadShoppingHistory, saveShoppingHistory } from "./shoppingHistory";

it("does not offer another household's saved product notes", () => {
  saveShoppingHistory([{ title: "Milk", category: "Dairy", unit: "L", note: "Private household note" }], "household-a");
  expect(loadShoppingHistory("household-b")).toEqual([]);
  expect(loadShoppingHistory("household-a")[0].note).toBe("Private household note");
});
