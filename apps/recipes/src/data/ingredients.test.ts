import { describe, expect, it } from "vitest";
import { formatIngredient, formatQuantity, ingredientsToText, parseIngredients, shoppingLinesFor } from "./ingredients";

describe("ingredients", () => {
  it("reads one ingredient per line, with amounts, units and notes", () => {
    expect(parseIngredients("- 500g beef mince\n1 onion, diced\n\n2 x tins tomatoes\nsalt")).toEqual([
      { name: "beef mince", quantity: 500, unit: "g", note: null },
      { name: "onion", quantity: 1, unit: null, note: "diced" },
      { name: "tins tomatoes", quantity: 2, unit: null, note: null },
      { name: "salt", quantity: null, unit: null, note: null },
    ]);
  });

  it("round-trips through the editable text", () => {
    const ingredients = parseIngredients("1.5 kg beef chuck, cubed\n½ cup rice\n3 eggs\npepper");
    expect(parseIngredients(ingredientsToText(ingredients))).toEqual(ingredients);
  });

  it("shows kitchen-friendly amounts when scaling", () => {
    expect(formatQuantity(1.5)).toBe("1½");
    expect(formatQuantity(0.333)).toBe("⅓");
    expect(formatQuantity(2.999)).toBe("3");
    expect(formatQuantity(12.5)).toBe("12.5");
    expect(formatIngredient({ name: "rice", quantity: 1, unit: "cup", note: "rinsed" }, 0.5)).toBe("½ cup rice, rinsed");
    expect(formatIngredient({ name: "salt", quantity: null, unit: null, note: null }, 2)).toBe("salt");
  });

  it("plans shopping lines: scaled, merged, categorised and flagged when already listed", () => {
    const lines = shoppingLinesFor([
      { name: "brown onion", quantity: 1, unit: null, note: "diced" },
      { name: "Brown onion", quantity: 1, unit: null, note: "sliced" },
      { name: "milk", quantity: 500, unit: "ml", note: null },
      { name: "salt", quantity: null, unit: null, note: null },
    ], 2, ["  MILK "]);
    expect(lines).toEqual([
      { title: "brown onion", quantity: 4, unit: null, note: null, category: "Produce", onList: false },
      { title: "milk", quantity: 1000, unit: "ml", note: null, category: "Dairy", onList: true },
      { title: "salt", quantity: null, unit: null, note: null, category: "Pantry", onList: false },
    ]);
  });
});
