import { describe, expect, it } from "vitest";
import { categoriseByKeyword, categoriseShoppingItem } from "./categorise";

describe("auto-categorise", () => {
  it.each([
    ["Bananas", "Produce"], ["cherry tomatoes", "Produce"], ["Capsicum", "Produce"], ["courgettes", "Produce"],
    ["Baby spinach", "Produce"], ["Sourdough", "Bakery"], ["Crumpets", "Bakery"], ["Milk", "Dairy"],
    ["Chocolate milk", "Dairy"], ["Greek yoghurt", "Dairy"], ["eggs", "Dairy"], ["Chicken thighs", "Meat & seafood"],
    ["Beef mince", "Meat & seafood"], ["prawns", "Meat & seafood"], ["Oats", "Pantry"], ["Peanut butter", "Pantry"],
    ["Coconut milk", "Pantry"], ["Tinned tomatoes", "Pantry"], ["Coffee beans", "Pantry"], ["Vegemite", "Pantry"],
    ["Ice cream", "Frozen"], ["Frozen peas", "Frozen"], ["Fish fingers", "Frozen"], ["Sparkling water", "Drinks"],
    ["Orange juice", "Drinks"], ["Toilet paper", "Household"], ["Dishwasher tablets", "Household"], ["Dish soap", "Household"],
    ["Bin bags", "Household"], ["Toothpaste", "Personal care"], ["Hand soap", "Personal care"], ["Nappies", "Baby"],
    ["Baby wipes", "Baby"], ["Cat food", "Pets"], ["Kitty litter", "Pets"], ["Hot dogs", "Meat & seafood"],
  ])("%s → %s", (title, category) => {
    expect(categoriseByKeyword(title)).toBe(category);
  });

  it("returns null for unknown words", () => {
    expect(categoriseByKeyword("Birthday present")).toBeNull();
    expect(categoriseShoppingItem("Birthday present")).toBe("Uncategorised");
  });

  it("prefers the category the household used before", () => {
    const history = [{ title: "oat milk", category: "Drinks", unit: null, note: null, quantity: null, timesBought: 0, lastBoughtAt: null }];
    expect(categoriseShoppingItem("Oat  Milk", history)).toBe("Drinks");
    expect(categoriseShoppingItem("Oat milk")).toBe("Dairy");
  });
});
