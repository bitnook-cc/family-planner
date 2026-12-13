/**
 * The Today dashboard is a 4 × 4 board that always fits the screen. Each widget
 * on it covers a rectangle of whole cells; widgets never overlap and never
 * leave the board. Widgets that aren't placed simply aren't shown. A tablet
 * keeps one layout for landscape and one for portrait, per device.
 */
export const boardSize = 4;
export const widgetIds = ["calendar", "tasks", "shopping", "weather", "clock"] as const;
export type WidgetId = (typeof widgetIds)[number];
export type Orientation = "landscape" | "portrait";

export interface Rect {
  /** Zero-based column and row of the top-left cell. */
  x: number;
  y: number;
  /** Columns and rows covered, at least 1. */
  w: number;
  h: number;
}

export interface WidgetPlacement extends Rect {
  id: WidgetId;
}

export type DashboardLayout = WidgetPlacement[];

const standard: DashboardLayout = [
  { id: "calendar", x: 0, y: 0, w: 2, h: 4 },
  { id: "tasks", x: 2, y: 0, w: 2, h: 3 },
  { id: "shopping", x: 2, y: 3, w: 2, h: 1 },
];

export const defaultLayouts: Record<Orientation, DashboardLayout> = {
  landscape: standard,
  portrait: standard,
};

/** The size a widget asks for when added; it shrinks to fit the free space. */
export const preferredSize: Record<WidgetId, { w: number; h: number }> = {
  calendar: { w: 2, h: 4 },
  tasks: { w: 2, h: 3 },
  shopping: { w: 1, h: 1 },
  weather: { w: 2, h: 1 },
  clock: { w: 1, h: 1 },
};

export const layoutStorageKey = (orientation: Orientation) => `homebase:dashboard:v2:${orientation}`;
/** Fired on window when a layout is saved, so an open dashboard picks it up. */
export const layoutChangedEvent = "homebase:dashboard-changed";

const isWidgetId = (value: unknown): value is WidgetId => widgetIds.includes(value as WidgetId);
const isCell = (value: unknown) => Number.isInteger(value) && (value as number) >= 0 && (value as number) < boardSize;

function overlaps(a: Rect, b: Rect) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function insideBoard(rect: Rect) {
  return rect.w >= 1 && rect.h >= 1 && rect.x >= 0 && rect.y >= 0 && rect.x + rect.w <= boardSize && rect.y + rect.h <= boardSize;
}

/** A rectangle can be used when it's on the board and clear of every other widget. */
export function canPlace(layout: DashboardLayout, rect: Rect, ignore?: WidgetId) {
  return insideBoard(rect) && layout.every((placement) => placement.id === ignore || !overlaps(placement, rect));
}

/** Keeps valid, non-overlapping widgets once each. Anything unreadable gives the default. */
export function normalizeLayout(value: unknown, orientation: Orientation): DashboardLayout {
  if (!Array.isArray(value)) return defaultLayouts[orientation];
  const layout: DashboardLayout = [];
  for (const entry of value as Partial<WidgetPlacement>[]) {
    if (!entry || !isWidgetId(entry.id) || layout.some((placement) => placement.id === entry.id)) continue;
    if (!isCell(entry.x) || !isCell(entry.y) || !Number.isInteger(entry.w) || !Number.isInteger(entry.h)) continue;
    const placement: WidgetPlacement = { id: entry.id, x: entry.x!, y: entry.y!, w: entry.w!, h: entry.h! };
    if (canPlace(layout, placement)) layout.push(placement);
  }
  return layout;
}

export function loadLayout(orientation: Orientation): DashboardLayout {
  try {
    const saved = localStorage.getItem(layoutStorageKey(orientation));
    return saved ? normalizeLayout(JSON.parse(saved), orientation) : defaultLayouts[orientation];
  } catch {
    return defaultLayouts[orientation];
  }
}

/** Saving null goes back to the default. */
export function saveLayout(orientation: Orientation, layout: DashboardLayout | null) {
  try {
    if (layout) localStorage.setItem(layoutStorageKey(orientation), JSON.stringify(layout));
    else localStorage.removeItem(layoutStorageKey(orientation));
  } catch {
    // Storage full or unavailable: the layout still works for this visit.
  }
  window.dispatchEvent(new Event(layoutChangedEvent));
}

/** Moves or resizes a widget, or returns null when the new rectangle isn't free. */
export function placeWidget(layout: DashboardLayout, id: WidgetId, rect: Rect): DashboardLayout | null {
  if (!canPlace(layout, rect, id)) return null;
  return layout.map((placement) => (placement.id === id ? { id, x: rect.x, y: rect.y, w: rect.w, h: rect.h } : placement));
}

export function removeWidget(layout: DashboardLayout, id: WidgetId): DashboardLayout {
  return layout.filter((placement) => placement.id !== id);
}

/**
 * Adds a widget with its top-left at an empty cell, as large as it would like
 * and the free space allows. Returns null if the cell is taken or it's already there.
 */
export function addWidget(layout: DashboardLayout, id: WidgetId, x: number, y: number): DashboardLayout | null {
  if (layout.some((placement) => placement.id === id)) return null;
  const want = preferredSize[id];
  let best: Rect | null = null;
  for (let w = Math.min(want.w, boardSize - x); w >= 1; w -= 1) {
    for (let h = Math.min(want.h, boardSize - y); h >= 1; h -= 1) {
      const rect = { x, y, w, h };
      if (canPlace(layout, rect) && (!best || w * h > best.w * best.h)) best = rect;
    }
  }
  return best ? [...layout, { id, ...best }] : null;
}

export function missingWidgets(layout: DashboardLayout) {
  return widgetIds.filter((id) => !layout.some((placement) => placement.id === id));
}

export function emptyCells(layout: DashboardLayout) {
  const cells: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < boardSize; y += 1) {
    for (let x = 0; x < boardSize; x += 1) {
      if (canPlace(layout, { x, y, w: 1, h: 1 })) cells.push({ x, y });
    }
  }
  return cells;
}

/** Reading order, for the phone stack and for keyboard users. */
export function readingOrder(layout: DashboardLayout) {
  return [...layout].sort((left, right) => left.y - right.y || left.x - right.x);
}

export function hasWidget(layout: DashboardLayout, id: WidgetId) {
  return layout.some((placement) => placement.id === id);
}

export function isDefaultLayout(layout: DashboardLayout, orientation: Orientation) {
  const sorted = (value: DashboardLayout) => JSON.stringify(readingOrder(value));
  return sorted(layout) === sorted(defaultLayouts[orientation]);
}
