import { describe, expect, it } from "vitest";
import { parseSharedShoppingText, parseShoppingLine } from "./shareParsing";

describe("shared text parsing", () => {
  it("splits a recipe's ingredients into lines with quantities", () => {
    const lines = parseSharedShoppingText({
      title: "Pancakes",
      text: "Ingredients:\n- 2 x milk\n• 500g flour\n* 3 eggs\n1. 1/2 cup sugar\n- 1 onion, finely chopped\n- Butter x2\n\nhttps://example.com/recipe",
    });
    expect(lines).toEqual([
      { title: "milk", quantity: 2, unit: null, note: null },
      { title: "flour", quantity: 500, unit: "g", note: null },
      { title: "eggs", quantity: 3, unit: null, note: null },
      { title: "sugar", quantity: 0.5, unit: "cup", note: null },
      { title: "onion", quantity: 1, unit: null, note: "finely chopped" },
      { title: "Butter", quantity: 2, unit: null, note: null },
    ]);
  });

  it("splits a single comma-separated line that looks like a list", () => {
    expect(parseSharedShoppingText({ text: "milk, eggs, bread and butter; apples" }).map((line) => line.title))
      .toEqual(["milk", "eggs", "bread and butter", "apples"]);
  });

  it("keeps a single sentence as one line and falls back to the title", () => {
    expect(parseSharedShoppingText({ text: "Pick up the dry cleaning" })).toHaveLength(1);
    expect(parseSharedShoppingText({ title: "Milk", text: "" })).toEqual([{ title: "Milk", quantity: null, unit: null, note: null }]);
    expect(parseSharedShoppingText({ text: "   " })).toEqual([]);
  });

  it("reads common quantity forms", () => {
    expect(parseShoppingLine("1.5kg potatoes")).toMatchObject({ title: "potatoes", quantity: 1.5, unit: "kg" });
    expect(parseShoppingLine("2 cups of flour")).toMatchObject({ title: "flour", quantity: 2, unit: "cups" });
    expect(parseShoppingLine("250 ml cream")).toMatchObject({ title: "cream", quantity: 250, unit: "ml" });
    expect(parseShoppingLine("½ lemon")).toMatchObject({ title: "lemon", quantity: 0.5 });
    expect(parseShoppingLine("Kleenex 3")).toMatchObject({ title: "Kleenex 3", quantity: null });
    expect(parseShoppingLine("2x Coke")).toMatchObject({ title: "Coke", quantity: 2 });
    expect(parseShoppingLine("42")).toBeNull();
  });
});
