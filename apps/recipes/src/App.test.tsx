import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { App } from "./App";
import { createDemoStore } from "./data/demoStore";
import { loadStarterRecipes } from "@homebase/core";
import { fixtureRecipes } from "./test/fixtureRecipes";
import type { RecipeStore, ShoppingLine } from "./data/types";

const fixtures = () => createDemoStore(fixtureRecipes);

function renderApp(store: RecipeStore = fixtures(), path = "/") {
  return render(<MemoryRouter initialEntries={[path]}><App store={store} /></MemoryRouter>);
}

describe("Recipes app", () => {
  it("lists, searches and filters recipes", async () => {
    const user = userEvent.setup();
    renderApp();
    expect(await screen.findByRole("link", { name: /Slow-cooked beef ragu/ })).toBeInTheDocument();
    await user.type(screen.getByRole("searchbox", { name: "Search recipes" }), "chia");
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByRole("link", { name: /Overnight oats/ })).toBeInTheDocument();
    await user.clear(screen.getByRole("searchbox", { name: "Search recipes" }));
    await user.click(screen.getByRole("button", { name: "Freezes" }));
    expect(screen.queryByRole("link", { name: /Overnight oats/ })).not.toBeInTheDocument();
  });

  it("creates a recipe from pasted ingredients and scales it", async () => {
    const user = userEvent.setup();
    renderApp(fixtures(), "/recipes/new");
    await user.type(await screen.findByRole("textbox", { name: "Name" }), "Pancakes");
    const servings = screen.getByRole("spinbutton", { name: "Serves" });
    await user.clear(servings);
    await user.type(servings, "2");
    await user.type(screen.getByRole("textbox", { name: /Ingredients/ }), "1 cup flour\n2 eggs\n300 ml milk");
    expect(screen.getByText("3 ingredients recognised")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save recipe" }));

    expect(await screen.findByRole("heading", { name: "Pancakes", level: 1 })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "More servings" }));
    await user.click(screen.getByRole("button", { name: "More servings" }));
    const ingredients = within(screen.getByRole("region", { name: "Ingredients" }));
    expect(ingredients.getByText("500 ml flour")).toBeInTheDocument();
    expect(ingredients.getByText("4 eggs")).toBeInTheDocument();
  });

  it("adds ingredients to shopping, skipping what's already on the list", async () => {
    const user = userEvent.setup();
    const added: ShoppingLine[][] = [];
    const store: RecipeStore = {
      ...fixtures(),
      openShoppingTitles: async () => ["Milk"],
      addToShopping: async (lines) => { added.push(lines); },
    };
    renderApp(store, "/recipes/demo-oats");
    await user.click(await screen.findByRole("button", { name: "Add to shopping" }));
    const dialog = await screen.findByRole("dialog", { name: "Add to shopping" });
    expect(await within(dialog).findByRole("checkbox", { name: /750 ml milk/ })).not.toBeChecked();
    await user.click(within(dialog).getByRole("checkbox", { name: /chia seeds/ }));
    await user.click(within(dialog).getByRole("button", { name: "Add 3 items" }));

    expect(added[0].map((line) => line.title)).toEqual(["rolled oats", "Greek yoghurt", "frozen berries"]);
    expect(added[0][0]).toMatchObject({ quantity: 625, unit: "ml", category: "Pantry" });
    expect(await screen.findByText("Added 3 items to the shopping list.")).toBeInTheDocument();
  });

  it("shows amounts in the units chosen in Settings", async () => {
    const user = userEvent.setup();
    renderApp(fixtures(), "/settings");
    await user.click(await screen.findByRole("radio", { name: /US customary/ }));
    await user.click(screen.getByRole("link", { name: "All recipes" }));
    await user.click(await screen.findByRole("link", { name: /Overnight oats/ }));
    const ingredients = within(await screen.findByRole("region", { name: "Ingredients" }));
    expect(ingredients.getByText("3 cups milk")).toBeInTheDocument();
    expect(ingredients.getByText("1 lb Greek yoghurt")).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "US customary units" }));
    await user.click(await screen.findByRole("radio", { name: /Metric/ }));
    expect(localStorage.getItem("homebase-recipes:units")).toBeNull();
  });

  it("deletes a recipe after a second tap", async () => {
    const user = userEvent.setup();
    renderApp(fixtures(), "/recipes/demo-curry");
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    await user.click(screen.getByRole("button", { name: "Tap again to delete" }));
    expect(await screen.findByRole("heading", { name: "Recipes" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Chickpea/ })).not.toBeInTheDocument();
  });

  it("finds Austrian dishes typed without umlauts", async () => {
    const user = userEvent.setup();
    renderApp(createDemoStore());
    const search = await screen.findByRole("searchbox", { name: "Search recipes" });
    for (const query of ["knodel", "knoedel", "griessnockerl"]) {
      await user.clear(search);
      await user.type(search, query);
      expect(screen.getByRole("status")).not.toHaveTextContent("No recipes match.");
    }
  });

  it("fills an empty collection from a recipe set", async () => {
    const user = userEvent.setup();
    renderApp(createDemoStore([]));
    await user.click(await screen.findByRole("link", { name: "Browse recipe sets" }));
    const sets = within(await screen.findByRole("list", { name: "Recipe sets" }));
    await user.click(sets.getByRole("button", { name: "Subscribe to Austrian classics" }));
    expect(await screen.findByText("Added 31 recipes from Austrian classics. New ones will arrive by themselves.")).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "All recipes" }));
    expect(await screen.findByText("31 recipes")).toBeInTheDocument();
  });

  it("adds single recipes from a set", async () => {
    const user = userEvent.setup();
    renderApp(createDemoStore([]), "/sets");
    await user.click(await screen.findByRole("button", { name: "See the recipes in Austrian classics" }));
    const list = within(await screen.findByRole("list", { name: "Recipes in Austrian classics" }));
    const add = list.getAllByRole("button", { name: /^Add / })[0];
    const title = add.getAttribute("aria-label")!.replace(/^Add /, "");
    await user.click(add);
    expect(await screen.findByText(`Added ${title} to your recipes.`)).toBeInTheDocument();
    await user.click(await list.findByRole("button", { name: title }));
    expect(await screen.findByRole("heading", { level: 1, name: title })).toBeInTheDocument();
  });

  it("merges duplicate recipes", async () => {
    const user = userEvent.setup();
    renderApp(createDemoStore([...fixtureRecipes, { ...fixtureRecipes[0], id: "ragu-copy" }]), "/sets");
    await user.click(await screen.findByRole("button", { name: "Merge duplicates" }));
    expect(await screen.findByText("Removed 1 duplicate recipe.")).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "All recipes" }));
    expect(await screen.findByText("3 recipes")).toBeInTheDocument();
  });

  it("starts the demo with the starter collection", async () => {
    renderApp(createDemoStore());
    const starters = await loadStarterRecipes();
    expect(await screen.findByText(`${starters.length} recipes`)).toBeInTheDocument();
  });
});
