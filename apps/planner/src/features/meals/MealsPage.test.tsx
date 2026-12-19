import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { Recipe } from "@homebase/core";
import { App } from "../../App";
import type { MealPlanEntry } from "../../integrations/mealPlan";
import { addDateDays, zonedParts } from "../../lib/time";
import { HouseholdProvider } from "../household/HouseholdProvider";
import { ResponsibilitiesProvider } from "../responsibilities/ResponsibilitiesProvider";
import { ShoppingProvider } from "../shopping/ShoppingProvider";
import { MealsProvider } from "./MealsProvider";

const today = zonedParts(new Date(), "Australia/Sydney").date;

const recipes: Recipe[] = [
  {
    id: "ragu", title: "Beef ragu", summary: "Slow-cooked ragu for the freezer.", servings: 4, prepMinutes: 20, cookMinutes: 180,
    fridgeDays: 4, freezerFriendly: true, tags: ["beef", "dinner", "italian"], sourceUrl: "https://example.com/ragu", photoUrl: null,
    ingredients: [
      { name: "beef mince", quantity: 500, unit: "g", note: null },
      { name: "Milk", quantity: 1, unit: "cup", note: null },
      { name: "onion", quantity: 1, unit: null, note: "diced" },
    ],
    method: "Brown the beef in {1 tbsp} oil.\nSimmer for 3 hours.", updatedAt: "2026-12-01T00:00:00Z",
  },
  {
    id: "oats", title: "Overnight oats", summary: null, servings: 2, prepMinutes: 5, cookMinutes: 0, fridgeDays: 4, freezerFriendly: false,
    tags: ["breakfast", "vegetarian"], sourceUrl: null, photoUrl: null, method: "Mix and chill.", updatedAt: "2026-12-01T00:00:00Z",
    ingredients: [{ name: "rolled oats", quantity: 1, unit: "cup", note: null }],
  },
];

const plan: MealPlanEntry[] = [
  { id: "p1", day: today, meal: "dinner", recipeId: "ragu", title: "Beef ragu", servings: 8, note: null },
  { id: "p2", day: today, meal: "lunch", recipeId: null, title: "Leftovers", servings: null, note: null },
];

function renderMeals(path = "/meals", entries = plan) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <HouseholdProvider>
        <ResponsibilitiesProvider>
          <ShoppingProvider>
            <MealsProvider demoEntries={entries} demoRecipes={recipes}>
              <App />
            </MealsProvider>
          </ShoppingProvider>
        </ResponsibilitiesProvider>
      </HouseholdProvider>
    </MemoryRouter>,
  );
}

describe("Meals", () => {
  it("shows the week's plan and removes a meal", async () => {
    const user = userEvent.setup();
    renderMeals();
    const week = screen.getByRole("region", { name: "Meal plan" });
    const day = within(week).getByRole("heading", { name: /^Today/ }).closest("li")!;
    expect(within(day as HTMLElement).getByRole("button", { name: "Beef ragu" })).toBeInTheDocument();
    await user.click(within(day as HTMLElement).getByRole("button", { name: "Remove Leftovers" }));
    expect(within(day as HTMLElement).queryByText("Leftovers")).not.toBeInTheDocument();
  });

  it("browses recipes and plans one for tomorrow", async () => {
    const user = userEvent.setup();
    renderMeals("/meals", []);
    await user.click(screen.getByRole("button", { name: "Recipes" }));
    await user.type(screen.getByRole("searchbox", { name: "Search recipes" }), "oats");
    expect(screen.getByText("1 of 2 recipes")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Overnight oats/ }));
    const sheet = screen.getByRole("dialog", { name: "Overnight oats" });
    await user.click(within(sheet).getByRole("button", { name: "Add to plan" }));
    const dialog = screen.getByRole("dialog", { name: "Add to meal plan" });
    expect(within(dialog).getByRole("combobox", { name: "Meal" })).toHaveValue("breakfast");
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Day" }), addDateDays(today, 1));
    await user.click(within(dialog).getByRole("button", { name: "Add to plan" }));
    expect(await screen.findByText("Overnight oats is planned for tomorrow.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Week" }));
    expect(screen.getByRole("button", { name: "Overnight oats" })).toBeInTheDocument();
  });

  it("plans something that isn't a recipe", async () => {
    const user = userEvent.setup();
    renderMeals("/meals", []);
    await user.click(screen.getAllByRole("button", { name: /^Add a meal on/ })[0]);
    const dialog = screen.getByRole("dialog", { name: "Add to meal plan" });
    await user.type(within(dialog).getByRole("textbox", { name: "Or something else" }), "Pizza night");
    await user.click(within(dialog).getByRole("button", { name: "Add to plan" }));
    expect(await screen.findByText("Pizza night")).toBeInTheDocument();
  });

  it("scales a recipe and adds its ingredients to shopping, skipping what's on the list", async () => {
    const user = userEvent.setup();
    renderMeals("/meals?view=recipes&recipe=ragu");
    const sheet = screen.getByRole("dialog", { name: "Beef ragu" });
    await user.click(within(sheet).getByRole("button", { name: "More servings" }));
    await user.click(within(sheet).getByRole("button", { name: "More servings" }));
    const ingredients = within(within(sheet).getByRole("region", { name: "Ingredients" }));
    expect(ingredients.getByText("750 g beef mince")).toBeInTheDocument();
    expect(within(sheet).getByText("Brown the beef in 1½ tbsp oil.")).toBeInTheDocument();
    await user.click(within(sheet).getByRole("button", { name: "Add to shopping" }));
    const dialog = screen.getByRole("dialog", { name: "Add to shopping" });
    // Milk is already on the demo shopping list.
    expect(within(dialog).getByRole("checkbox", { name: "Milk, 375 ml, already on the list" })).not.toBeChecked();
    await user.click(within(dialog).getByRole("button", { name: "Add 2 items" }));
    expect(await screen.findByText("Added 2 items to the shopping list.")).toBeInTheDocument();
  });

  it("shops for the whole week", async () => {
    const user = userEvent.setup();
    renderMeals();
    await user.click(screen.getByRole("button", { name: "Shop for this week" }));
    const dialog = screen.getByRole("dialog", { name: "Add to shopping" });
    // The ragu is planned for 8, twice the recipe.
    expect(within(dialog).getByRole("checkbox", { name: "Beef mince, 1 kg" })).toBeChecked();
    expect(within(dialog).getByText(/1 planned recipe/)).toBeInTheDocument();
  });

  it("shows planned meals on the dashboard widget", async () => {
    localStorage.setItem("homebase:dashboard:v3:4x4", JSON.stringify([{ id: "meals", x: 0, y: 0, w: 2, h: 2 }]));
    renderMeals("/");
    const widget = await screen.findByRole("region", { name: "Meals" });
    expect(within(widget).getByText("Today")).toBeInTheDocument();
    expect(within(widget).getByRole("link", { name: /Beef ragu/ })).toHaveAttribute("href", "/meals?recipe=ragu");
  });
});
