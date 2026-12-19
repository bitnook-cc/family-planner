import { expect, test } from "@playwright/test";

test("a recipe goes from new to the shopping list", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "New recipe" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Browser lasagne");
  await page.getByRole("textbox", { name: /Ingredients/ }).fill("500g beef mince\n1 jar pasta sauce\nlasagne sheets");
  await page.getByRole("button", { name: "Save recipe" }).click();
  await expect(page.getByRole("heading", { name: "Browser lasagne", level: 1 })).toBeVisible();

  await page.getByRole("button", { name: "Add to shopping" }).click();
  const dialog = page.getByRole("dialog", { name: "Add to shopping" });
  await dialog.getByRole("button", { name: "Add 3 items" }).click();
  await expect(page.getByText("Added 3 items to the shopping list.")).toBeVisible();

  // Saved in the browser: still there after a reload.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Browser lasagne", level: 1 })).toBeVisible();
});

test("the demo starts with the starter collection, searchable and filterable", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText(/^\d+ recipes$/)).toBeVisible();
  await page.getByRole("searchbox", { name: "Search recipes" }).fill("vegetarian quick");
  await expect(page.getByText(/^\d+ of \d+ recipes$/)).toBeVisible();
  await page.getByRole("searchbox", { name: "Search recipes" }).fill("");
  const filters = page.getByRole("group", { name: "Filter recipes" });
  await filters.getByRole("combobox", { name: "Cooking" }).selectOption("slow-cooked");
  await expect(page.getByText(/^\d+ of \d+ recipes$/)).toBeVisible();
  await filters.getByRole("button", { name: "Quick" }).click();
  await filters.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByText(/^\d+ recipes$/)).toBeVisible();
});

test("pages fit the screen without sideways scrolling", async ({ page }) => {
  await page.goto("/");
  const firstRecipe = await page.locator(".recipe-card").first().getAttribute("href");
  for (const path of ["/", firstRecipe!, "/recipes/new"]) {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBeTruthy();
  }
});
