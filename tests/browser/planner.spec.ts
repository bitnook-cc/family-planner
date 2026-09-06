import { test, expect } from "@playwright/test";

test("quick capture stays on the current tab and traps then restores keyboard focus", async ({ page }) => {
  await page.goto("/shopping");
  const capture = page.getByRole("button", { name: "Quick add", exact: true });
  await capture.click();
  await page.getByRole("button", { name: "Task or routine", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Create task" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Title", { exact: true }).fill("Captured from shopping");
  await dialog.getByRole("button", { name: "Save task" }).focus();
  await page.keyboard.press("Tab");
  expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBeTruthy();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(capture).toBeFocused();
  await expect(page).toHaveURL(/\/shopping$/);
});

test("dashboard tomorrow link and task filters are usable", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Tomorrow", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "See calendar", exact: true }).click();
  await expect(page).toHaveURL(/\/calendar\?date=\d{4}-\d{2}-\d{2}/);
  await page.goto("/tasks");
  await page.getByRole("searchbox", { name: "Search tasks" }).fill("no-matching-task-xyz");
  await expect(page.getByText("No tasks match these filters.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByRole("searchbox", { name: "Search tasks" })).toHaveValue("");
});

test("tasks persist while switching focused screens", async ({ page }) => {
  await page.goto("/tasks");
  await page.getByRole("button", { name: "Add task", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Browser regression task");
  await page.getByRole("button", { name: "Save task" }).click();
  await expect(page.getByText("Browser regression task", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Shopping", exact: true }).click();
  await page.getByRole("link", { name: "Tasks", exact: true }).click();
  await expect(page.getByText("Browser regression task", { exact: true })).toBeVisible();
});

test("only wide calendar views can overflow horizontally", async ({ page }) => {
  for (const path of ["/", "/tasks", "/shopping", "/reminders", "/settings"]) {
    await page.goto(path);
    expect(await page.locator(".app-main").evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBeTruthy();
  }
  await page.goto("/calendar");
  await page.getByRole("switch", { name: "Household view" }).click();
  expect(await page.locator(".app-main").evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBeTruthy();
});
