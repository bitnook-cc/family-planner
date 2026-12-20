import { test, expect } from "@playwright/test";

test("phones get four tabs around Add and Today as one scrolling list", async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.startsWith("phone"), "Phone layout only");
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Primary navigation" });
  await expect(nav.getByRole("link")).toHaveText(["Today", "Calendar", "Tasks", "Shopping"]);
  await expect(nav.getByRole("button", { name: "Quick add", exact: true })).toBeVisible();
  await expect(page.locator(".phone-today-stack > .card").first()).toBeVisible();
  await expect(page.getByRole("navigation", { name: "More" }).getByRole("link", { name: "Meals" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBeTruthy();
  // Scrolled to the end, the last card sits above the tab bar.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const last = await page.locator(".phone-today-stack > .card").last().boundingBox();
  const bar = await nav.boundingBox();
  expect(last!.y + last!.height).toBeLessThanOrEqual(bar!.y + 1);
});

test("dashboard widgets fit the screen and clear fixed capture and navigation", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.startsWith("phone"), "Phones show Today as a list, not the board");
  await page.goto("/");
  const widgets = page.locator(".dashboard-grid > .widget");
  await expect(widgets.first()).toBeVisible();
  // The board fills the screen without scrolling.
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1)).toBeTruthy();
  const captureBox = await page.getByRole("button", { name: "Quick add", exact: true }).boundingBox();
  const navBox = await page.getByRole("navigation", { name: "Primary navigation" }).boundingBox();
  expect(captureBox).not.toBeNull();
  expect(navBox).not.toBeNull();
  type Box = NonNullable<typeof captureBox>;
  const clear = (a: Box, b: Box) => a.x + a.width <= b.x || a.x >= b.x + b.width || a.y + a.height <= b.y || a.y >= b.y + b.height;
  for (const widget of await widgets.all()) {
    const box = await widget.boundingBox();
    expect(box).not.toBeNull();
    expect(clear(box!, captureBox!)).toBeTruthy();
    expect(clear(box!, navBox!)).toBeTruthy();
  }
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

test("dashboard calendar link and task filters are usable", async ({ page }) => {
  await page.goto("/");
  const calendar = page.getByRole("region", { name: "Calendar" });
  await expect(calendar).toBeVisible();
  await calendar.getByRole("link", { name: "Open", exact: true }).click();
  await expect(page).toHaveURL(/\/calendar/);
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
