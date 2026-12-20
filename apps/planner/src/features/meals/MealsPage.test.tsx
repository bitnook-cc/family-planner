import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import type { Recipe } from "@homebase/core";
import { App } from "../../App";
import type { MealPlanEntry } from "../../integrations/mealPlan";
import { addDateDays, zonedParts } from "../../lib/time";
import { HouseholdProvider } from "../household/HouseholdProvider";
import { ResponsibilitiesProvider } from "../responsibilities/ResponsibilitiesProvider";
import { ShoppingProvider } from "../shopping/ShoppingProvider";
import { MealsProvider } from "./MealsProvider";
import { weekStart } from "./mealPlanning";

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

function renderMeals(path = "/meals", entries = plan, demoRecipes = recipes) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <HouseholdProvider>
        <ResponsibilitiesProvider>
          <ShoppingProvider>
            <MealsProvider demoEntries={entries} demoRecipes={demoRecipes}>
              <App />
            </MealsProvider>
          </ShoppingProvider>
        </ResponsibilitiesProvider>
      </HouseholdProvider>
    </MemoryRouter>,
  );
}

describe("Meals", () => {
  afterEach(() => localStorage.clear());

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
    await user.click(within(screen.getByRole("navigation", { name: "Meals" })).getByRole("link", { name: "Recipes" }));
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
    await user.click(within(screen.getByRole("navigation", { name: "Meals" })).getByRole("link", { name: "Plan" }));
    // On a Sunday, tomorrow is in next week.
    if (weekStart(addDateDays(today, 1)) !== weekStart(today)) await user.click(screen.getByRole("button", { name: "Next week" }));
    expect(screen.getByRole("button", { name: "Overnight oats" })).toBeInTheDocument();
  });

  it("browses the recipes to plan one for a day", async () => {
    const user = userEvent.setup();
    renderMeals("/meals", []);
    const tomorrow = addDateDays(today, 1);
    await user.click(screen.getAllByRole("button", { name: /^Add a meal on/ })[0]);
    let dialog = screen.getByRole("dialog", { name: "Add to meal plan" });
    await user.type(within(dialog).getByRole("searchbox", { name: "Find a recipe" }), "lasagne");
    expect(within(dialog).getByText("No recipes match “lasagne”.")).toBeInTheDocument();
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Day" }), tomorrow);
    await user.click(within(dialog).getByRole("button", { name: "Browse recipes" }));
    expect(screen.getByText(/Pick a recipe for/).textContent).toBe("Pick a recipe for tomorrow");
    await user.click(screen.getByRole("button", { name: /Overnight oats/ }));
    await user.click(within(screen.getByRole("dialog", { name: "Overnight oats" })).getByRole("button", { name: "Add to plan" }));
    dialog = screen.getByRole("dialog", { name: "Add to meal plan" });
    expect(within(dialog).getByRole("combobox", { name: "Day" })).toHaveValue(tomorrow);
    await user.click(within(dialog).getByRole("button", { name: "Add to plan" }));
    expect(await screen.findByText("Overnight oats is planned for tomorrow.")).toBeInTheDocument();
    // Back on the week, with the meal on it.
    expect(await screen.findByRole("region", { name: "Meal plan" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Overnight oats" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("fills an empty collection from a recipe set", async () => {
    const user = userEvent.setup();
    renderMeals("/meals/recipes", [], []);
    expect(screen.getByText("No recipes yet")).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Browse recipe sets" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Recipe sets" })).toBeInTheDocument();
    const sets = within(await screen.findByRole("list", { name: "Recipe sets" }));
    await user.click(sets.getByRole("button", { name: "Subscribe to One pot and one pan" }));
    expect(await screen.findByText("Added 25 recipes from One pot and one pan. New ones will arrive by themselves.")).toBeInTheDocument();
    expect(await sets.findByRole("button", { name: "Unsubscribe from One pot and one pan" })).toBeInTheDocument();
    // Recipes already in the collection aren't added twice.
    await user.click(sets.getByRole("button", { name: "Subscribe to Indian batch cooking" }));
    expect(await screen.findByText("Added 8 recipes from Indian batch cooking. New ones will arrive by themselves.")).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Recipes" }));
    expect(await screen.findByText("33 recipes")).toBeInTheDocument();
  });

  it("shows a set's recipes to add one by one or subscribe to", async () => {
    const user = userEvent.setup();
    renderMeals("/meals/recipes/sets", [], []);
    await user.click(await screen.findByRole("button", { name: "See the recipes in One pot and one pan" }));
    expect(await screen.findByRole("heading", { name: "One pot and one pan" })).toBeInTheDocument();
    expect(screen.getByText("25 recipes · 0 in your library")).toBeInTheDocument();
    const list = within(screen.getByRole("list", { name: "Recipes in One pot and one pan" }));
    expect(list.queryByText("In your library")).not.toBeInTheDocument();
    await user.click(list.getByRole("button", { name: "Add Jambalaya" }));
    expect(await screen.findByText("Added Jambalaya to your recipes.")).toBeInTheDocument();
    expect(await list.findByText("In your library")).toBeInTheDocument();
    expect(screen.getByText("25 recipes · 1 in your library")).toBeInTheDocument();
    // Subscribing adds the rest.
    await user.click(screen.getByRole("button", { name: "Subscribe to One pot and one pan" }));
    expect(await screen.findByText("Added 24 recipes from One pot and one pan. New ones will arrive by themselves.")).toBeInTheDocument();
    expect(await screen.findByText("25 recipes · you have them all")).toBeInTheDocument();
    // A recipe in the library opens from the set.
    await user.click(list.getByRole("button", { name: "Jambalaya" }));
    expect(await screen.findByRole("heading", { name: "Jambalaya" })).toBeInTheDocument();
  });

  it("merges duplicate recipes", async () => {
    const user = userEvent.setup();
    renderMeals("/meals/recipes/sets", plan, [...recipes, { ...recipes[0], id: "ragu-copy", updatedAt: "2020-01-01T00:00:00Z" }]);
    expect(await screen.findByRole("heading", { name: "1 duplicate recipe" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Merge duplicates" }));
    expect(await screen.findByText("Removed 1 duplicate recipe.")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "1 duplicate recipe" })).not.toBeInTheDocument();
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
    renderMeals("/meals/recipes?recipe=ragu");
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

  it("writes a new recipe", async () => {
    const user = userEvent.setup();
    renderMeals("/meals/recipes");
    await user.click(screen.getByRole("button", { name: "New recipe" }));
    expect(screen.getByRole("heading", { name: "New recipe" })).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Pea soup");
    await user.type(screen.getByRole("textbox", { name: /^Ingredients/ }), "500 g split peas{enter}1 onion, diced");
    expect(screen.getByText("2 ingredients recognised")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save recipe" }));
    const sheet = await screen.findByRole("dialog", { name: "Pea soup" });
    expect(within(sheet).getByText("500 g split peas")).toBeInTheDocument();
    expect(screen.getByText("3 recipes")).toBeInTheDocument();
  });

  it("edits a recipe, and the plan shows its new name", async () => {
    const user = userEvent.setup();
    renderMeals("/meals/recipes?recipe=ragu");
    await user.click(within(screen.getByRole("dialog", { name: "Beef ragu" })).getByRole("button", { name: "Edit" }));
    const name = screen.getByRole("textbox", { name: "Name" });
    expect(name).toHaveValue("Beef ragu");
    await user.clear(name);
    await user.type(name, "Sunday ragu");
    await user.click(screen.getByRole("button", { name: "Save recipe" }));
    expect(await screen.findByRole("dialog", { name: "Sunday ragu" })).toBeInTheDocument();
    await user.click(within(screen.getByRole("dialog", { name: "Sunday ragu" })).getByRole("button", { name: "Close" }));
    await user.click(within(screen.getByRole("navigation", { name: "Meals" })).getByRole("link", { name: "Plan" }));
    expect(screen.getByRole("button", { name: "Sunday ragu" })).toBeInTheDocument();
  });

  it("deletes a recipe after a second tap, keeping its planned meal", async () => {
    const user = userEvent.setup();
    renderMeals("/meals/recipes?recipe=ragu");
    const sheet = screen.getByRole("dialog", { name: "Beef ragu" });
    await user.click(within(sheet).getByRole("button", { name: "Delete" }));
    await user.click(within(sheet).getByRole("button", { name: "Tap again to delete" }));
    expect(await screen.findByText("Beef ragu was deleted.")).toBeInTheDocument();
    expect(screen.getByText("1 recipe")).toBeInTheDocument();
    await user.click(within(screen.getByRole("navigation", { name: "Meals" })).getByRole("link", { name: "Plan" }));
    // Still planned, no longer a link to a recipe.
    expect(screen.getByText("Beef ragu", { selector: "span" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Beef ragu" })).not.toBeInTheDocument();
  });

  it("shows recipes in the units chosen in Settings", async () => {
    localStorage.setItem("homebase-recipes:units", "us");
    renderMeals("/meals/recipes?recipe=ragu");
    const sheet = screen.getByRole("dialog", { name: "Beef ragu" });
    expect(within(sheet).getByText("1 lb beef mince")).toBeInTheDocument();
    expect(within(sheet).getByRole("link", { name: "US customary units" })).toHaveAttribute("href", "/settings#recipe-units");
  });

  it("filters recipes by quick, cuisine and the other tag types", async () => {
    const user = userEvent.setup();
    renderMeals("/meals/recipes");
    const filters = within(screen.getByRole("group", { name: "Filter recipes" }));
    await user.click(filters.getByRole("button", { name: "Quick" }));
    expect(screen.getByText("1 of 2 recipes")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Overnight oats/ })).toBeInTheDocument();
    await user.click(filters.getByRole("button", { name: "Quick" }));
    await user.selectOptions(filters.getByRole("combobox", { name: "Cuisine" }), "italian");
    expect(screen.getByRole("button", { name: /Beef ragu/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Overnight oats/ })).not.toBeInTheDocument();
    await user.selectOptions(filters.getByRole("combobox", { name: "Meal" }), "breakfast");
    expect(screen.getByText("No recipes match.")).toBeInTheDocument();
    await user.click(filters.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByText("2 recipes")).toBeInTheDocument();
    expect(filters.getByRole("combobox", { name: "Cuisine" })).toHaveValue("");
  });
});
