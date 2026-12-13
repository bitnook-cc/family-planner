import { useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { Move, Plus, X } from "lucide-react";
import { ModalBackdrop } from "../dashboard/ModalBackdrop";
import { useDialog } from "../../lib/useDialog";
import { addWidget, emptyCells, missingWidgets, placeWidget, readingOrder, removeWidget } from "./dashboardLayout";
import type { BoardSize, DashboardLayout, Rect, WidgetId } from "./dashboardLayout";

export interface WidgetDefinition {
  label: string;
  icon: ReactNode;
  content: ReactNode;
}

type Gesture = { id: WidgetId; mode: "move" | "resize"; pointerX: number; pointerY: number; rect: Rect; stepX: number; stepY: number };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const keySteps: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

function cellStyle(rect: Rect) {
  return { "--x": rect.x + 1, "--y": rect.y + 1, "--w": rect.w, "--h": rect.h } as CSSProperties;
}

/**
 * The Today board: widgets sit at their cells on a grid sized for the screen
 * (see boardSizeFor). On very short screens they stack in reading order.
 *
 * While customizing, each widget can be dragged anywhere on its face to move
 * it, resized from its corner, or removed, and empty cells add widgets. Arrow
 * keys on the move and resize handles do the same one cell at a time. Widgets
 * in the way make room, and the board shows the result live while dragging;
 * a change that can't fit everything snaps back.
 */
export function DashboardGrid({
  board,
  layout,
  widgets,
  customizing = false,
  onChange,
}: {
  board: BoardSize;
  layout: DashboardLayout;
  widgets: Record<WidgetId, WidgetDefinition>;
  customizing?: boolean;
  onChange?: (layout: DashboardLayout) => void;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const [draft, setDraft] = useState<{ id: WidgetId; rect: Rect } | null>(null);
  const [adding, setAdding] = useState<{ x: number; y: number } | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const missing = missingWidgets(layout);
  // While dragging, show where everything would end up.
  const preview = draft ? placeWidget(layout, draft.id, draft.rect, board) : null;
  const shown = preview ?? layout;

  const commit = (id: WidgetId, rect: Rect, verb: string) => {
    const next = placeWidget(layout, id, rect, board);
    if (next) {
      onChange?.(next);
      const moved = next.filter((placement) => {
        const before = layout.find((candidate) => candidate.id === placement.id);
        return placement.id !== id && (before?.x !== placement.x || before?.y !== placement.y);
      });
      setAnnouncement(`${widgets[id].label} ${verb}.${moved.length ? ` ${moved.map((placement) => widgets[placement.id].label).join(" and ")} made room.` : ""}`);
    } else {
      setAnnouncement(`No room there. ${widgets[id].label} stays where it was.`);
    }
  };

  const rectFor = (current: Gesture, clientX: number, clientY: number): Rect => {
    const dx = Math.round((clientX - current.pointerX) / current.stepX);
    const dy = Math.round((clientY - current.pointerY) / current.stepY);
    const { rect } = current;
    if (current.mode === "move") {
      return { ...rect, x: clamp(rect.x + dx, 0, board.cols - rect.w), y: clamp(rect.y + dy, 0, board.rows - rect.h) };
    }
    return { ...rect, w: clamp(rect.w + dx, 1, board.cols - rect.x), h: clamp(rect.h + dy, 1, board.rows - rect.y) };
  };

  const start = (id: WidgetId, mode: Gesture["mode"]) => (event: ReactPointerEvent<HTMLElement>) => {
    const element = grid.current;
    const placement = layout.find((candidate) => candidate.id === id);
    if (!element || !placement) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const gapX = Number.parseFloat(style.columnGap) || 0;
    const gapY = Number.parseFloat(style.rowGap) || 0;
    gesture.current = {
      id,
      mode,
      pointerX: event.clientX,
      pointerY: event.clientY,
      rect: placement,
      stepX: (box.width + gapX) / board.cols || 1,
      stepY: (box.height + gapY) / board.rows || 1,
    };
    setDraft({ id, rect: placement });
  };

  const move = (event: ReactPointerEvent<HTMLElement>) => {
    const current = gesture.current;
    if (!current) return;
    setDraft({ id: current.id, rect: rectFor(current, event.clientX, event.clientY) });
  };

  const end = (event: ReactPointerEvent<HTMLElement>) => {
    const current = gesture.current;
    gesture.current = null;
    setDraft(null);
    if (!current) return;
    // Use the release point: the last pointermove may not have rendered yet.
    const rect = rectFor(current, event.clientX, event.clientY);
    const unchanged = rect.x === current.rect.x && rect.y === current.rect.y && rect.w === current.rect.w && rect.h === current.rect.h;
    if (!unchanged) commit(current.id, rect, current.mode === "move" ? "moved" : "resized");
  };

  const cancel = () => {
    gesture.current = null;
    setDraft(null);
  };

  const nudge = (id: WidgetId, mode: Gesture["mode"]) => (event: KeyboardEvent<HTMLElement>) => {
    const step = keySteps[event.key];
    const placement = layout.find((candidate) => candidate.id === id);
    if (!step || !placement) return;
    event.preventDefault();
    const [dx, dy] = step;
    const rect = mode === "move"
      ? { ...placement, x: placement.x + dx, y: placement.y + dy }
      : { ...placement, w: placement.w + dx, h: placement.h + dy };
    commit(id, rect, mode === "move" ? "moved" : "resized");
  };

  const add = (id: WidgetId) => {
    if (!adding) return;
    const next = addWidget(layout, id, adding.x, adding.y, board);
    setAdding(null);
    if (next) {
      onChange?.(next);
      setAnnouncement(`${widgets[id].label} added.`);
    }
  };

  return (
    <div
      className={`dashboard-grid${customizing ? " customizing" : ""}`}
      ref={grid}
      style={{ "--cols": board.cols, "--rows": board.rows } as CSSProperties}
    >
      {customizing ? emptyCells(shown, board).map((cell) => (
        <button
          aria-label={missing.length ? `Add a widget at column ${cell.x + 1}, row ${cell.y + 1}` : "Empty cell"}
          className="dashboard-empty-cell"
          disabled={!missing.length}
          key={`${cell.x}-${cell.y}`}
          onClick={() => setAdding(cell)}
          style={cellStyle({ ...cell, w: 1, h: 1 })}
          type="button"
        >
          {missing.length ? <Plus size={22} aria-hidden="true" /> : null}
        </button>
      )) : null}
      {readingOrder(layout).map((original) => {
        const placement = shown.find((candidate) => candidate.id === original.id) ?? original;
        const widget = widgets[placement.id];
        const dragging = draft?.id === placement.id;
        const rect = dragging ? draft.rect : placement;
        const invalid = dragging && !preview;
        return (
          <div
            className={`widget${dragging ? " dragging" : ""}${invalid ? " invalid" : ""}`}
            data-widget={placement.id}
            key={placement.id}
            style={cellStyle(rect)}
          >
            <div className="widget-content" inert={customizing || undefined}>{widget.content}</div>
            {customizing ? (
              <div className="widget-edit">
                <button
                  aria-label={`Move ${widget.label}`}
                  className="widget-move"
                  onKeyDown={nudge(placement.id, "move")}
                  onLostPointerCapture={cancel}
                  onPointerCancel={cancel}
                  onPointerDown={start(placement.id, "move")}
                  onPointerMove={move}
                  onPointerUp={end}
                  title="Drag to move. Arrow keys move one cell."
                  type="button"
                >
                  <span className="widget-edit-label">
                    <Move size={16} aria-hidden="true" />
                    {widget.label}
                    <small>{rect.w} × {rect.h}</small>
                  </span>
                </button>
                <button aria-label={`Remove ${widget.label}`} className="widget-remove" onClick={() => onChange?.(removeWidget(layout, placement.id))} type="button">
                  <X size={18} aria-hidden="true" />
                </button>
                <button
                  aria-label={`Resize ${widget.label}`}
                  className="widget-resize"
                  onKeyDown={nudge(placement.id, "resize")}
                  onLostPointerCapture={cancel}
                  onPointerCancel={cancel}
                  onPointerDown={start(placement.id, "resize")}
                  onPointerMove={move}
                  onPointerUp={end}
                  title="Drag to resize. Arrow keys resize one cell."
                  type="button"
                />
              </div>
            ) : null}
          </div>
        );
      })}
      {adding ? (
        <WidgetCatalogue
          onClose={() => setAdding(null)}
          onPick={add}
          options={missing.map((id) => ({ id, label: widgets[id].label, icon: widgets[id].icon }))}
        />
      ) : null}
      <p className="visually-hidden" role="status">{announcement}</p>
    </div>
  );
}

function WidgetCatalogue({ options, onPick, onClose }: {
  options: Array<{ id: WidgetId; label: string; icon: ReactNode }>;
  onPick: (id: WidgetId) => void;
  onClose: () => void;
}) {
  const ref = useDialog(onClose);
  return (
    <ModalBackdrop>
      <section ref={ref} role="dialog" aria-modal="true" aria-labelledby="widget-catalogue-title" className="event-dialog widget-catalogue">
        <div className="event-dialog-heading">
          <h2 id="widget-catalogue-title">Add a widget</h2>
          <button aria-label="Close" onClick={onClose} type="button"><X size={20} aria-hidden="true" /></button>
        </div>
        <div className="widget-catalogue-options">
          {options.map((option) => (
            <button className="widget-catalogue-option" data-widget-kind={option.id} key={option.id} onClick={() => onPick(option.id)} type="button">
              <span className="widget-catalogue-icon">{option.icon}</span>
              {option.label}
            </button>
          ))}
        </div>
      </section>
    </ModalBackdrop>
  );
}
