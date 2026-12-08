import { test, expect } from "@playwright/test";

test("the last dashboard item clears fixed capture and navigation", async ({ page }) => {
  await page.goto("/");
  const item = page.locator(".today-side > :last-child");
  await item.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const itemBox = await item.boundingBox();
  const captureBox = await page.getByRole("button", { name: "Quick add", exact: true }).boundingBox();
  const navBox = await page.getByRole("navigation", { name: "Primary navigation" }).boundingBox();
  expect(itemBox).not.toBeNull();
  expect(captureBox).not.toBeNull();
  const clear = (box: NonNullable<typeof captureBox>) => itemBox!.x + itemBox!.width <= box.x ||
    itemBox!.x >= box.x + box.width ||
    itemBox!.y + itemBox!.height <= box.y ||
    itemBox!.y >= box.y + box.height;
  expect(clear(captureBox!)).toBeTruthy();
  expect(clear(navBox!)).toBeTruthy();
});

test("capture editors remain reachable in a short viewport", async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await page.goto("/tasks");
  await page.getByRole("button", { name: "Quick add", exact: true }).click();
  await page.getByRole("button", { name: "Task or routine", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Create task" });
  await dialog.getByLabel("Title", { exact: true }).fill("Short viewport capture");
  await dialog.getByRole("button", { name: "Save task" }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByText("Short viewport capture", { exact: true })).toBeVisible();
});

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
  await page.getByRole("button", { name: "Search tasks" }).click();
  await page.getByRole("searchbox", { name: "Search tasks" }).fill("no-matching-task-xyz");
  await expect(page.getByText("No tasks match these filters.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByRole("searchbox", { name: "Search tasks" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Pack library book", exact: false }).first()).toBeVisible();
});

test("settings sections are easy to reach without horizontal scrolling", async ({ page }) => {
  // Previously enabled picture mode must not bring the retired UI back.
  await page.addInitScript(() => localStorage.setItem("homebase.picture-mode.v1", JSON.stringify({
    enabled: true, inactivityMinutes: 1, slideSeconds: 10, mediaSourceId: "all",
  })));
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Picture mode" })).toHaveCount(0);
  await expect(page.getByText(/Connect Google Photos/i)).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event("homebase:start-picture-mode")));
  await expect(page.locator(".picture-mode")).toHaveCount(0);
  const navigation = page.getByRole("navigation", { name: "Settings sections" });
  await navigation.getByRole("link", { name: "This device", exact: true }).click();
  await expect(page.getByRole("heading", { name: "This device", exact: true })).toBeInViewport();
  await navigation.getByRole("link", { name: "Connections", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Connections and account", exact: true })).toBeInViewport();
  await expect(page.getByRole("region", { name: "Connection settings" }).getByRole("button", { name: "Sign out" })).toBeAttached();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBeTruthy();
});

test("installed app shell can reload the cached demo offline", async ({ page, context }) => {
  await page.goto("/tasks");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Tasks", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Quick add", exact: true })).toBeVisible();
  await context.setOffline(false);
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
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  for (const path of ["/", "/tasks", "/shopping", "/reminders", "/settings"]) {
    await page.goto(path);
    expect(await fits()).toBeTruthy();
  }
  await page.goto("/calendar");
  await page.getByRole("switch", { name: "Household view" }).click();
  expect(await fits()).toBeTruthy();
});
