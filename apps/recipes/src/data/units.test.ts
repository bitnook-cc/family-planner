import { describe, expect, it } from "vitest";
import { formatIngredient, formatMethod, parseAmount, shoppingLinesFor } from "./ingredients";
import { convertAmount, convertTemperatures } from "./units";

describe("unit conversion", () => {
  it("converts to metric (SI) with kitchen-friendly rounding", () => {
    expect(convertAmount({ quantity: 1, unit: "lb" }, "metric")).toEqual({ quantity: 455, unit: "g" });
    expect(convertAmount({ quantity: 3, unit: "lbs" }, "metric")).toEqual({ quantity: 1.36, unit: "kg" });
    expect(convertAmount({ quantity: 8, unit: "oz" }, "metric")).toEqual({ quantity: 225, unit: "g" });
    expect(convertAmount({ quantity: 1.5, unit: "cups" }, "metric")).toEqual({ quantity: 375, unit: "ml" });
    expect(convertAmount({ quantity: 0.33, unit: "cup" }, "metric")).toEqual({ quantity: 85, unit: "ml" });
    // Spoons are metric kitchen measures too.
    expect(convertAmount({ quantity: 2, unit: "tbsp" }, "metric")).toEqual({ quantity: 2, unit: "tbsp" });
    expect(convertAmount({ quantity: 6, unit: "cups" }, "metric")).toEqual({ quantity: 1.5, unit: "l" });
    // Already metric stays put; counts and unknown units are never converted.
    expect(convertAmount({ quantity: 500, unit: "g" }, "metric")).toEqual({ quantity: 500, unit: "g" });
    expect(convertAmount({ quantity: 3, unit: "cloves" }, "metric")).toEqual({ quantity: 3, unit: "cloves" });
    expect(convertAmount({ quantity: null, unit: null }, "metric")).toEqual({ quantity: null, unit: null });
  });

  it("converts to US customary", () => {
    expect(convertAmount({ quantity: 500, unit: "g" }, "us")).toEqual({ quantity: 1, unit: "lb" });
    expect(convertAmount({ quantity: 100, unit: "g" }, "us")).toEqual({ quantity: 3.5, unit: "oz" });
    expect(convertAmount({ quantity: 250, unit: "ml" }, "us")).toEqual({ quantity: 1, unit: "cup" });
    expect(convertAmount({ quantity: 750, unit: "ml" }, "us")).toEqual({ quantity: 3, unit: "cups" });
    expect(convertAmount({ quantity: 30, unit: "ml" }, "us")).toEqual({ quantity: 2, unit: "tbsp" });
    expect(convertAmount({ quantity: 5, unit: "ml" }, "us")).toEqual({ quantity: 1, unit: "tsp" });
    expect(convertAmount({ quantity: 1, unit: "kg" }, "us")).toEqual({ quantity: 2.25, unit: "lb" });
  });

  it("leaves amounts as written when asked", () => {
    expect(convertAmount({ quantity: 1, unit: "lb" }, "original")).toEqual({ quantity: 1, unit: "lb" });
  });

  it("formats scaled, converted ingredients", () => {
    expect(formatIngredient({ name: "flour", quantity: 1, unit: "cup", note: null }, 1.5, "metric")).toBe("375 ml flour");
    expect(formatIngredient({ name: "beef mince", quantity: 500, unit: "g", note: "lean" }, 1, "us")).toBe("1 lb beef mince, lean");
    expect(formatIngredient({ name: "milk", quantity: 250, unit: "ml", note: null }, 0.5, "us")).toBe("½ cup milk");
  });

  it("adds up the same ingredient written in different units for shopping", () => {
    const lines = shoppingLinesFor([
      { name: "milk", quantity: 1, unit: "cup", note: null },
      { name: "milk", quantity: 250, unit: "ml", note: null },
    ], 1, [], "metric");
    expect(lines).toEqual([expect.objectContaining({ title: "milk", quantity: 500, unit: "ml" })]);
  });

  it("converts oven temperatures in the method", () => {
    expect(convertTemperatures("Bake at 350°F for 20 minutes.", "metric")).toBe("Bake at 175°C for 20 minutes.");
    expect(convertTemperatures("Heat the oven to 200°C.", "us")).toBe("Heat the oven to 390°F.");
    expect(convertTemperatures("Roast at 400°F (200°C).", "metric")).toBe("Roast at 200°C.");
    expect(convertTemperatures("Roast at 200 °C (400 °F).", "us")).toBe("Roast at 400°F.");
    expect(convertTemperatures("Heat the oven to 200C.", "us")).toBe("Heat the oven to 390°F.");
    expect(convertTemperatures("Heat the oven to 200C.", "metric")).toBe("Heat the oven to 200°C.");
    expect(convertTemperatures("Bake at 350°F.", "original")).toBe("Bake at 350°F.");
  });

  it("reads amounts in the usual ways", () => {
    expect(parseAmount("2")).toBe(2);
    expect(parseAmount("1.5")).toBe(1.5);
    expect(parseAmount("1,5")).toBe(1.5);
    expect(parseAmount("1/2")).toBe(0.5);
    expect(parseAmount("1 1/2")).toBe(1.5);
    expect(parseAmount("1½")).toBe(1.5);
    expect(parseAmount("a few")).toBeNull();
    expect(parseAmount("0")).toBeNull();
  });

  it("scales and converts tagged amounts in method steps", () => {
    const step = "Stir in {2 cups} of the cheese and {1 tbsp} oil, then bake at {350°F} for {20 min}.";
    expect(formatMethod(step, 1, "metric")).toBe("Stir in 500 ml of the cheese and 1 tbsp oil, then bake at 175°C for 20 min.");
    expect(formatMethod(step, 0.5, "us")).toBe("Stir in 1 cup of the cheese and 1½ tsp oil, then bake at 350°F for 20 min.");
    expect(formatMethod("Add {250 g} butter.", 1, "original")).toBe("Add 250 g butter.");
    expect(formatMethod("Whisk {2} eggs.", 2, "metric")).toBe("Whisk 4 eggs.");
    // Text that isn't an amount loses only its braces.
    expect(formatMethod("Season {to taste}.", 1, "metric")).toBe("Season to taste.");
    // Untagged amounts stay as written.
    expect(formatMethod("Add 2 cups stock.", 1, "metric")).toBe("Add 2 cups stock.");
  });
});
