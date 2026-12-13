import { beforeEach, describe, expect, it } from "vitest";
import {
  addWidget,
  canPlace,
  defaultLayouts,
  emptyCells,
  isDefaultLayout,
  layoutStorageKey,
  loadLayout,
  missingWidgets,
  normalizeLayout,
  placeWidget,
  readingOrder,
  removeWidget,
  saveLayout,
} from "./dashboardLayout";

const ids = (layout: { id: string }[]) => layout.map((placement) => placement.id);

describe("dashboard layout", () => {
  beforeEach(() => localStorage.clear());

  it("starts from a default that fills the board, and survives broken saved data", () => {
    expect(loadLayout("landscape")).toEqual(defaultLayouts.landscape);
    expect(emptyCells(defaultLayouts.landscape)).toEqual([]);
    localStorage.setItem(layoutStorageKey("landscape"), "{not json");
    expect(loadLayout("landscape")).toEqual(defaultLayouts.landscape);
  });

  it("keeps valid widgets once each and drops overlapping or off-board ones", () => {
    const layout = normalizeLayout([
      { id: "clock", x: 0, y: 0, w: 1, h: 1 },
      { id: "photos", x: 1, y: 0, w: 1, h: 1 },
      { id: "clock", x: 3, y: 3, w: 1, h: 1 },
      { id: "weather", x: 0, y: 0, w: 2, h: 1 },
      { id: "tasks", x: 3, y: 0, w: 2, h: 1 },
      { id: "shopping", x: 1, y: 1, w: 1, h: 1 },
    ], "landscape");
    expect(layout).toEqual([
      { id: "clock", x: 0, y: 0, w: 1, h: 1 },
      { id: "shopping", x: 1, y: 1, w: 1, h: 1 },
    ]);
  });

  it("moves and resizes only into free cells on the board", () => {
    const layout = defaultLayouts.landscape;
    expect(placeWidget(layout, "shopping", { x: 2, y: 3, w: 1, h: 1 })).toContainEqual({ id: "shopping", x: 2, y: 3, w: 1, h: 1 });
    // Onto another widget, or past the edge.
    expect(placeWidget(layout, "shopping", { x: 0, y: 3, w: 2, h: 1 })).toBeNull();
    expect(placeWidget(layout, "shopping", { x: 3, y: 3, w: 2, h: 1 })).toBeNull();
    expect(canPlace(layout, { x: 0, y: 0, w: 2, h: 4 }, "calendar")).toBe(true);
  });

  it("adds a widget as large as the free space allows", () => {
    let layout = removeWidget(defaultLayouts.landscape, "tasks");
    expect(missingWidgets(layout)).toEqual(["tasks", "weather", "clock"]);
    layout = addWidget(layout, "weather", 2, 0)!;
    expect(layout.at(-1)).toEqual({ id: "weather", x: 2, y: 0, w: 2, h: 1 });
    layout = addWidget(layout, "clock", 3, 1)!;
    expect(layout.at(-1)).toEqual({ id: "clock", x: 3, y: 1, w: 1, h: 1 });
    // Taken cell, or already on the board.
    expect(addWidget(layout, "tasks", 0, 0)).toBeNull();
    expect(addWidget(layout, "clock", 2, 1)).toBeNull();
    layout = addWidget(layout, "tasks", 2, 1)!;
    expect(layout.at(-1)).toEqual({ id: "tasks", x: 2, y: 1, w: 1, h: 2 });
    expect(ids(readingOrder(layout))).toEqual(["calendar", "weather", "tasks", "clock", "shopping"]);
  });

  it("saves per orientation and resets to the default", () => {
    const changed = removeWidget(defaultLayouts.portrait, "shopping");
    saveLayout("portrait", changed);
    expect(loadLayout("portrait")).toEqual(changed);
    expect(loadLayout("landscape")).toEqual(defaultLayouts.landscape);
    expect(isDefaultLayout(changed, "portrait")).toBe(false);
    saveLayout("portrait", null);
    expect(isDefaultLayout(loadLayout("portrait"), "portrait")).toBe(true);
  });
});
