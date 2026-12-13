/**
 * The Today dashboard is a 4 × 4 board that always fits the screen. Each widget
 * covers a block of cells (3 × 4, 1 × 1, …) and the widgets fill the board in
 * order. A tablet keeps one layout for landscape and one for portrait, since
 * the same blocks rarely suit both. Layouts are kept per device.
 */
export const boardSize = 4;
export const widgetIds = ["calendar", "tasks", "shopping"] as const;
export type WidgetId = (typeof widgetIds)[number];
export type Orientation = "landscape" | "portrait";
export const orientations: Orientation[] = ["landscape", "portrait"];

export interface WidgetPlacement {
  id: WidgetId;
  /** Columns covered, 1–4. */
  w: number;
  /** Rows covered, 1–4. */
  h: number;
  hidden: boolean;
}

export type DashboardLayout = WidgetPlacement[];

/** Both defaults fill the board exactly. */
export const defaultLayouts: Record<Orientation, DashboardLayout> = {
  landscape: [
    { id: "calendar", w: 2, h: 4, hidden: false },
    { id: "tasks", w: 2, h: 3, hidden: false },
    { id: "shopping", w: 2, h: 1, hidden: false },
  ],
  portrait: [
    { id: "calendar", w: 2, h: 4, hidden: false },
    { id: "tasks", w: 2, h: 3, hidden: false },
    { id: "shopping", w: 2, h: 1, hidden: false },
  ],
};

export const layoutStorageKey = (orientation: Orientation) => `homebase:dashboard:${orientation}`;
/** Fired on window when a layout is saved, so an open dashboard picks it up. */
export const layoutChangedEvent = "homebase:dashboard-changed";

const isWidgetId = (value: unknown): value is WidgetId => widgetIds.includes(value as WidgetId);
const cells = (value: unknown, fallback: number) =>
  Number.isInteger(value) && (value as number) >= 1 && (value as number) <= boardSize ? (value as number) : fallback;

/** Keeps known widgets once each, and appends any the saved layout doesn't know yet. */
export function normalizeLayout(value: unknown, orientation: Orientation): DashboardLayout {
  const defaults = defaultLayouts[orientation];
  const seen = new Set<WidgetId>();
  const layout: DashboardLayout = [];
  if (Array.isArray(value)) {
    for (const entry of value as Partial<WidgetPlacement>[]) {
      if (!entry || !isWidgetId(entry.id) || seen.has(entry.id)) continue;
      seen.add(entry.id);
      const fallback = defaults.find((placement) => placement.id === entry.id)!;
      layout.push({ id: entry.id, w: cells(entry.w, fallback.w), h: cells(entry.h, fallback.h), hidden: entry.hidden === true });
    }
  }
  for (const placement of defaults) {
    if (!seen.has(placement.id)) layout.push({ ...placement });
  }
  return layout;
}

export function loadLayout(orientation: Orientation): DashboardLayout {
  try {
    const saved = localStorage.getItem(layoutStorageKey(orientation));
    return normalizeLayout(saved ? JSON.parse(saved) : null, orientation);
  } catch {
    return normalizeLayout(null, orientation);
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

/** One step earlier (-1) or later (+1). */
export function stepWidget(layout: DashboardLayout, id: WidgetId, step: -1 | 1): DashboardLayout {
  const from = layout.findIndex((placement) => placement.id === id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= layout.length) return layout;
  const next = [...layout];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

export function resizeWidget(layout: DashboardLayout, id: WidgetId, w: number, h: number): DashboardLayout {
  return layout.map((placement) => (placement.id === id ? { ...placement, w: cells(w, placement.w), h: cells(h, placement.h) } : placement));
}

export function setWidgetHidden(layout: DashboardLayout, id: WidgetId, hidden: boolean): DashboardLayout {
  return layout.map((placement) => (placement.id === id ? { ...placement, hidden } : placement));
}

export function isDefaultLayout(layout: DashboardLayout, orientation: Orientation) {
  return JSON.stringify(layout) === JSON.stringify(defaultLayouts[orientation]);
}

export interface PlacedWidget extends WidgetPlacement {
  /** Zero-based column and row of the top-left cell. */
  x: number;
  y: number;
}

/**
 * Places the visible widgets in order, each in the first free spot scanning
 * row by row (like CSS dense flow). Widgets with no room left are returned in
 * `overflow` so Settings can say so; the board never grows past 4 × 4.
 */
export function packLayout(layout: DashboardLayout) {
  const taken = Array.from({ length: boardSize }, () => Array<boolean>(boardSize).fill(false));
  const free = (x: number, y: number, w: number, h: number) => {
    for (let row = y; row < y + h; row += 1) {
      for (let column = x; column < x + w; column += 1) if (taken[row][column]) return false;
    }
    return true;
  };
  const placed: PlacedWidget[] = [];
  const overflow: WidgetPlacement[] = [];
  for (const placement of layout) {
    if (placement.hidden) continue;
    let spot: { x: number; y: number } | null = null;
    for (let y = 0; y + placement.h <= boardSize && !spot; y += 1) {
      for (let x = 0; x + placement.w <= boardSize; x += 1) {
        if (free(x, y, placement.w, placement.h)) { spot = { x, y }; break; }
      }
    }
    if (!spot) { overflow.push(placement); continue; }
    for (let row = spot.y; row < spot.y + placement.h; row += 1) {
      for (let column = spot.x; column < spot.x + placement.w; column += 1) taken[row][column] = true;
    }
    placed.push({ ...placement, ...spot });
  }
  const emptyCells = taken.flat().filter((cell) => !cell).length;
  return { placed, overflow, emptyCells };
}
