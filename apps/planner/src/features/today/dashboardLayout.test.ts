import { beforeEach, describe, expect, it } from "vitest";
import {
  addWidget,
  boardSizeFor,
  canPlace,
  defaultLayout,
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
import type { BoardSize, DashboardLayout } from "./dashboardLayout";

const ids = (layout: { id: string }[]) => layout.map((placement) => placement.id);
const square: BoardSize = { cols: 4, rows: 4 };
const at = (layout: DashboardLayout | null, id: string) => layout?.find((placement) => placement.id === id);

describe("dashboard layout", () => {
  beforeEach(() => localStorage.clear());

  it("gives bigger screens more cells, within limits", () => {
    expect(boardSizeFor(375, 812)).toEqual({ cols: 2, rows: 4 });
    expect(boardSizeFor(375, 667)).toEqual({ cols: 2, rows: 3 });
    expect(boardSizeFor(768, 1024)).toEqual({ cols: 3, rows: 5 });
    expect(boardSizeFor(1024, 768)).toEqual({ cols: 4, rows: 4 });
    expect(boardSizeFor(1280, 800)).toEqual({ cols: 5, rows: 4 });
    expect(boardSizeFor(2560, 1440)).toEqual({ cols: 6, rows: 5 });
  });

  it("has a default that fills every board size", () => {
    for (const cols of [2, 3, 4, 5, 6]) {
      for (const rows of [3, 4, 5]) {
        const board = { cols, rows };
        const layout = defaultLayout(board);
        expect(emptyCells(layout, board)).toEqual([]);
        expect(normalizeLayout(layout, board)).toEqual(layout);
      }
    }
  });

  it("loads the default when nothing or something broken is saved", () => {
    expect(loadLayout(square)).toEqual(defaultLayout(square));
    localStorage.setItem(layoutStorageKey(square), "{not json");
    expect(loadLayout(square)).toEqual(defaultLayout(square));
  });

  it("keeps valid widgets once each and drops overlapping or off-board ones", () => {
    const layout = normalizeLayout([
      { id: "clock", x: 0, y: 0, w: 1, h: 1 },
      { id: "photos", x: 1, y: 0, w: 1, h: 1 },
      { id: "clock", x: 3, y: 3, w: 1, h: 1 },
      { id: "weather", x: 0, y: 0, w: 2, h: 1 },
      { id: "tasks", x: 3, y: 0, w: 2, h: 1 },
      { id: "shopping", x: 1, y: 1, w: 1, h: 1 },
    ], square);
    expect(layout).toEqual([
      { id: "clock", x: 0, y: 0, w: 1, h: 1 },
      { id: "shopping", x: 1, y: 1, w: 1, h: 1 },
    ]);
  });

  it("moves and resizes within the board", () => {
    const layout = defaultLayout(square);
    expect(at(placeWidget(layout, "shopping", { x: 2, y: 3, w: 1, h: 1 }, square), "shopping")).toEqual({ id: "shopping", x: 2, y: 3, w: 1, h: 1 });
    expect(placeWidget(layout, "shopping", { x: 3, y: 3, w: 2, h: 1 }, square)).toBeNull();
    expect(canPlace(layout, { x: 0, y: 0, w: 2, h: 4 }, square, "calendar")).toBe(true);
  });

  it("swaps with a widget of the same size and pushes others to the nearest free spot", () => {
    const board = { cols: 4, rows: 3 };
    const layout: DashboardLayout = [
      { id: "clock", x: 0, y: 0, w: 1, h: 1 },
      { id: "shopping", x: 1, y: 0, w: 1, h: 1 },
      { id: "tasks", x: 2, y: 0, w: 2, h: 2 },
    ];
    const swapped = placeWidget(layout, "clock", { x: 1, y: 0, w: 1, h: 1 }, board);
    expect(at(swapped, "clock")).toMatchObject({ x: 1, y: 0 });
    expect(at(swapped, "shopping")).toMatchObject({ x: 0, y: 0 });
    // Growing Clock over Shopping and into To do pushes both out of the way.
    const grown = placeWidget(layout, "clock", { x: 0, y: 0, w: 3, h: 1 }, board)!;
    expect(at(grown, "clock")).toMatchObject({ x: 0, y: 0, w: 3, h: 1 });
    expect(at(grown, "tasks")).toMatchObject({ x: 2, y: 1, w: 2, h: 2 });
    expect(at(grown, "shopping")).toMatchObject({ x: 1, y: 1 });
    // No room anywhere for the widgets in the way.
    expect(placeWidget(defaultLayout(square), "shopping", { x: 0, y: 3, w: 2, h: 1 }, square)).toBeNull();
  });

  it("adds a widget as large as the free space allows", () => {
    let layout = removeWidget(defaultLayout(square), "tasks");
    expect(missingWidgets(layout)).toEqual(["tasks", "meals", "weather", "clock"]);
    layout = addWidget(layout, "weather", 2, 0, square)!;
    expect(layout.at(-1)).toEqual({ id: "weather", x: 2, y: 0, w: 2, h: 1 });
    layout = addWidget(layout, "clock", 3, 1, square)!;
    expect(layout.at(-1)).toEqual({ id: "clock", x: 3, y: 1, w: 1, h: 1 });
    // Taken cell, or already on the board.
    expect(addWidget(layout, "tasks", 0, 0, square)).toBeNull();
    expect(addWidget(layout, "clock", 2, 1, square)).toBeNull();
    layout = addWidget(layout, "tasks", 2, 1, square)!;
    expect(layout.at(-1)).toEqual({ id: "tasks", x: 2, y: 1, w: 1, h: 2 });
    expect(ids(readingOrder(layout))).toEqual(["calendar", "weather", "tasks", "clock", "shopping"]);
  });

  it("saves per board size and resets to the default", () => {
    const portrait = { cols: 3, rows: 5 };
    const changed = removeWidget(defaultLayout(portrait), "shopping");
    saveLayout(portrait, changed);
    expect(loadLayout(portrait)).toEqual(changed);
    expect(loadLayout(square)).toEqual(defaultLayout(square));
    expect(isDefaultLayout(changed, portrait)).toBe(false);
    saveLayout(portrait, null);
    expect(isDefaultLayout(loadLayout(portrait), portrait)).toBe(true);
  });
});
