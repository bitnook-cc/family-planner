import { test, expect } from "@playwright/test";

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
