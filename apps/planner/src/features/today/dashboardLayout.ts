/**
 * The Today dashboard is a board of whole cells that always fits the screen.
 * Bigger screens get more cells (2 × 3 on a small phone, up to 6 × 5 on a large
 * display), so a cell stays roughly the same size everywhere. Each widget
 * covers a rectangle of cells; widgets never overlap and never leave the
 * board. Widgets that aren't placed simply aren't shown. Each board size keeps
 * its own layout, per device, so a tablet has one for landscape and one for
 * portrait.
 */
export const widgetIds = ["calendar", "tasks", "shopping", "meals", "weather", "clock"] as const;
export type WidgetId = (typeof widgetIds)[number];

export interface BoardSize {
  cols: number;
  rows: number;
}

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

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Smallest comfortable cell, in CSS pixels. */
const minCell = { width: 220, height: 140 };

/**
 * The board for a viewport: as many cells as fit at a comfortable size, from
 * 2 × 3 to 6 × 5. The chrome estimates match the shell: a side rail on wide
 * landscape screens, otherwise a bottom tab bar, plus the page header.
 */
export function boardSizeFor(width: number, height: number): BoardSize {
  const rail = height >= 560 && ((width > height && width >= 900) || width >= 1280);
  const boardWidth = Math.min(width - (rail ? 92 : 0), 1480) - 48;
  const boardHeight = height - (rail ? 32 : 156) - 90;
  return {
    cols: clamp(Math.floor(boardWidth / minCell.width), 2, 6),
    rows: clamp(Math.floor(boardHeight / minCell.height), 3, 5),
  };
}

export const sameBoard = (a: BoardSize, b: BoardSize) => a.cols === b.cols && a.rows === b.rows;

/** Calendar on the left, To do and Shopping beside it; below it on narrow boards. */
export function defaultLayout({ cols, rows }: BoardSize): DashboardLayout {
  if (cols <= 2) {
    const calendarRows = Math.ceil(rows / 2);
    return [
      { id: "calendar", x: 0, y: 0, w: cols, h: calendarRows },
      { id: "tasks", x: 0, y: calendarRows, w: 1, h: rows - calendarRows },
      { id: "shopping", x: 1, y: calendarRows, w: 1, h: rows - calendarRows },
    ];
  }
  const calendarCols = cols - Math.floor(cols / 2);
  const side = cols - calendarCols;
  return [
    { id: "calendar", x: 0, y: 0, w: calendarCols, h: rows },
    { id: "tasks", x: calendarCols, y: 0, w: side, h: rows - 1 },
    { id: "shopping", x: calendarCols, y: rows - 1, w: side, h: 1 },
  ];
}

/** The size a widget asks for when added; it shrinks to fit the free space. */
export const preferredSize: Record<WidgetId, { w: number; h: number }> = {
  calendar: { w: 2, h: 4 },
  tasks: { w: 2, h: 3 },
  shopping: { w: 1, h: 1 },
  meals: { w: 2, h: 2 },
  weather: { w: 2, h: 1 },
  clock: { w: 1, h: 1 },
};

export const layoutStorageKey = ({ cols, rows }: BoardSize) => `homebase:dashboard:v3:${cols}x${rows}`;
/** Fired on window when a layout is saved, so an open dashboard picks it up. */
export const layoutChangedEvent = "homebase:dashboard-changed";

const isWidgetId = (value: unknown): value is WidgetId => widgetIds.includes(value as WidgetId);
const isCount = (value: unknown) => Number.isInteger(value) && (value as number) >= 0;

function overlaps(a: Rect, b: Rect) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function insideBoard(rect: Rect, board: BoardSize) {
  return rect.w >= 1 && rect.h >= 1 && rect.x >= 0 && rect.y >= 0 && rect.x + rect.w <= board.cols && rect.y + rect.h <= board.rows;
}

/** A rectangle can be used when it's on the board and clear of every other widget. */
export function canPlace(layout: DashboardLayout, rect: Rect, board: BoardSize, ignore?: WidgetId) {
  return insideBoard(rect, board) && layout.every((placement) => placement.id === ignore || !overlaps(placement, rect));
}

/** Keeps valid, non-overlapping widgets once each. Anything unreadable gives the default. */
export function normalizeLayout(value: unknown, board: BoardSize): DashboardLayout {
  if (!Array.isArray(value)) return defaultLayout(board);
  const layout: DashboardLayout = [];
  for (const entry of value as Partial<WidgetPlacement>[]) {
    if (!entry || !isWidgetId(entry.id) || layout.some((placement) => placement.id === entry.id)) continue;
    if (!isCount(entry.x) || !isCount(entry.y) || !isCount(entry.w) || !isCount(entry.h)) continue;
    const placement: WidgetPlacement = { id: entry.id, x: entry.x!, y: entry.y!, w: entry.w!, h: entry.h! };
    if (canPlace(layout, placement, board)) layout.push(placement);
  }
  return layout;
}

export function loadLayout(board: BoardSize): DashboardLayout {
  try {
    const saved = localStorage.getItem(layoutStorageKey(board));
    return saved ? normalizeLayout(JSON.parse(saved), board) : defaultLayout(board);
  } catch {
    return defaultLayout(board);
  }
}

/** Saving null goes back to the default. */
export function saveLayout(board: BoardSize, layout: DashboardLayout | null) {
  try {
    if (layout) localStorage.setItem(layoutStorageKey(board), JSON.stringify(layout));
    else localStorage.removeItem(layoutStorageKey(board));
  } catch {
    // Storage full or unavailable: the layout still works for this visit.
  }
  window.dispatchEvent(new Event(layoutChangedEvent));
}

/** The free top-left cell for a widget of this size nearest to where it was. */
function nearestFreeSpot(layout: DashboardLayout, placement: WidgetPlacement, board: BoardSize) {
  let best: { x: number; y: number; distance: number } | null = null;
  for (let y = 0; y + placement.h <= board.rows; y += 1) {
    for (let x = 0; x + placement.w <= board.cols; x += 1) {
      const distance = Math.abs(x - placement.x) + Math.abs(y - placement.y);
      if ((!best || distance < best.distance) && canPlace(layout, { x, y, w: placement.w, h: placement.h }, board)) best = { x, y, distance };
    }
  }
  return best ? { x: best.x, y: best.y } : null;
}

/**
 * Moves or resizes a widget. Widgets in the way make room: they take the
 * spot the widget left if they fit there (so dropping onto a widget of the
 * same size swaps the two), otherwise the nearest free spot. Returns null when
 * the rectangle is off the board or there's no room for everything.
 */
export function placeWidget(layout: DashboardLayout, id: WidgetId, rect: Rect, board: BoardSize): DashboardLayout | null {
  const moving = layout.find((placement) => placement.id === id);
  if (!moving || !insideBoard(rect, board)) return null;
  const next: WidgetPlacement = { id, x: rect.x, y: rect.y, w: rect.w, h: rect.h };
  const settled: DashboardLayout = [next, ...layout.filter((placement) => placement.id !== id && !overlaps(placement, next))];
  const inTheWay = layout
    .filter((placement) => placement.id !== id && overlaps(placement, next))
    .sort((a, b) => b.w * b.h - a.w * a.h);
  for (const placement of inTheWay) {
    const swap = { x: moving.x, y: moving.y };
    const spot = canPlace(settled, { ...swap, w: placement.w, h: placement.h }, board) ? swap : nearestFreeSpot(settled, placement, board);
    if (!spot) return null;
    settled.push({ ...placement, ...spot });
  }
  // Keep the original order, so results compare cleanly.
  return layout.map((placement) => settled.find((candidate) => candidate.id === placement.id)!);
}

export function removeWidget(layout: DashboardLayout, id: WidgetId): DashboardLayout {
  return layout.filter((placement) => placement.id !== id);
}

/**
 * Adds a widget with its top-left at an empty cell, as large as it would like
 * and the free space allows. Returns null if the cell is taken or it's already there.
 */
export function addWidget(layout: DashboardLayout, id: WidgetId, x: number, y: number, board: BoardSize): DashboardLayout | null {
  if (layout.some((placement) => placement.id === id)) return null;
  const want = preferredSize[id];
  let best: Rect | null = null;
  for (let w = Math.min(want.w, board.cols - x); w >= 1; w -= 1) {
    for (let h = Math.min(want.h, board.rows - y); h >= 1; h -= 1) {
      const rect = { x, y, w, h };
      if (canPlace(layout, rect, board) && (!best || w * h > best.w * best.h)) best = rect;
    }
  }
  return best ? [...layout, { id, ...best }] : null;
}

export function missingWidgets(layout: DashboardLayout) {
  return widgetIds.filter((id) => !layout.some((placement) => placement.id === id));
}

export function emptyCells(layout: DashboardLayout, board: BoardSize) {
  const cells: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < board.rows; y += 1) {
    for (let x = 0; x < board.cols; x += 1) {
      if (canPlace(layout, { x, y, w: 1, h: 1 }, board)) cells.push({ x, y });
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

export function isDefaultLayout(layout: DashboardLayout, board: BoardSize) {
  const sorted = (value: DashboardLayout) => JSON.stringify(readingOrder(value));
  return sorted(layout) === sorted(defaultLayout(board));
}
