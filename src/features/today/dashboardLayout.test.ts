import { beforeEach, describe, expect, it } from "vitest";
import {
  defaultLayouts,
  isDefaultLayout,
  layoutStorageKey,
  loadLayout,
  normalizeLayout,
  packLayout,
  resizeWidget,
  saveLayout,
  setWidgetHidden,
  stepWidget,
} from "./dashboardLayout";

const order = (layout: { id: string }[]) => layout.map((placement) => placement.id);

describe("dashboard layout", () => {
  beforeEach(() => localStorage.clear());

  it("starts from the default for each orientation and survives broken saved data", () => {
    expect(loadLayout("landscape")).toEqual(defaultLayouts.landscape);
    expect(loadLayout("portrait")).toEqual(defaultLayouts.portrait);
    localStorage.setItem(layoutStorageKey("landscape"), "{not json");
    expect(loadLayout("landscape")).toEqual(defaultLayouts.landscape);
  });

  it("keeps a saved layout, dropping unknown widgets and adding new ones at the end", () => {
    const layout = normalizeLayout([
      { id: "shopping", w: 4, h: 1, hidden: false },
      { id: "photos", w: 1, h: 1, hidden: false },
      { id: "shopping", w: 1, h: 1, hidden: true },
      { id: "tasks", w: 9, h: 0, hidden: true },
    ], "landscape");
    expect(layout[0]).toEqual({ id: "shopping", w: 4, h: 1, hidden: false });
    // Sizes off the 4 × 4 board fall back to the widget's default.
    expect(layout[1]).toEqual({ id: "tasks", w: 2, h: 3, hidden: true });
    expect(order(layout)).toEqual(["shopping", "tasks", "calendar"]);
  });

  it("steps, resizes, hides and shows widgets", () => {
    let layout = stepWidget(defaultLayouts.landscape, "shopping", -1);
    expect(order(layout)).toEqual(["calendar", "shopping", "tasks"]);
    expect(stepWidget(layout, "calendar", -1)).toBe(layout);
    layout = resizeWidget(layout, "tasks", 4, 3);
    expect(layout.find((placement) => placement.id === "tasks")).toMatchObject({ w: 4, h: 3 });
    layout = setWidgetHidden(layout, "tasks", true);
    expect(packLayout(layout).placed.map((placement) => placement.id)).toEqual(["calendar", "shopping"]);
    layout = setWidgetHidden(layout, "tasks", false);
    expect(order(layout)).toEqual(["calendar", "shopping", "tasks"]);
  });

  it("packs both defaults to fill the board exactly", () => {
    const landscape = packLayout(defaultLayouts.landscape);
    expect(landscape.emptyCells).toBe(0);
    expect(landscape.placed.map(({ id, x, y }) => [id, x, y])).toEqual([["calendar", 0, 0], ["tasks", 2, 0], ["shopping", 2, 3]]);
    const portrait = packLayout(defaultLayouts.portrait);
    expect(portrait.emptyCells).toBe(0);
    expect(portrait.placed.map(({ id, x, y }) => [id, x, y])).toEqual([["calendar", 0, 0], ["tasks", 2, 0], ["shopping", 2, 3]]);
  });

  it("reports widgets that no longer fit instead of growing the board", () => {
    const layout = resizeWidget(defaultLayouts.landscape, "tasks", 3, 2);
    const packed = packLayout(layout);
    expect(packed.overflow.map((placement) => placement.id)).toEqual(["tasks"]);
    expect(packed.placed.map((placement) => placement.id)).toEqual(["calendar", "shopping"]);
  });

  it("saves per orientation and resets to the default", () => {
    const changed = resizeWidget(defaultLayouts.portrait, "calendar", 4, 1);
    saveLayout("portrait", changed);
    expect(loadLayout("portrait")).toEqual(changed);
    expect(loadLayout("landscape")).toEqual(defaultLayouts.landscape);
    expect(isDefaultLayout(changed, "portrait")).toBe(false);
    saveLayout("portrait", null);
    expect(isDefaultLayout(loadLayout("portrait"), "portrait")).toBe(true);
  });
});
