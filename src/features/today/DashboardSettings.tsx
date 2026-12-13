import { useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { CalendarDays, ChevronDown, ChevronUp, CircleCheckBig, LayoutGrid, RotateCcw, ShoppingBasket } from "lucide-react";
import { SettingsCard } from "../settings/SettingsCard";
import { useDashboardLayout, useOrientation } from "./useDashboardLayout";
import { boardSize, isDefaultLayout, orientations, packLayout, resizeWidget, saveLayout, setWidgetHidden, stepWidget } from "./dashboardLayout";
import type { DashboardLayout, Orientation, WidgetId } from "./dashboardLayout";

const widgetInfo: Record<WidgetId, { label: string; icon: ReactNode }> = {
  calendar: { label: "Calendar", icon: <CalendarDays size={18} aria-hidden="true" /> },
  tasks: { label: "To do", icon: <CircleCheckBig size={18} aria-hidden="true" /> },
  shopping: { label: "Shopping", icon: <ShoppingBasket size={18} aria-hidden="true" /> },
};

const orientationLabel: Record<Orientation, string> = { landscape: "Landscape", portrait: "Portrait" };

/** Tap a cell on a small 4 × 4 board: the widget then covers everything up to it. */
function SizePicker({ label, w, h, onChange }: { label: string; w: number; h: number; onChange: (w: number, h: number) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="widget-size">
      <button aria-expanded={open} aria-label={`${label} size, ${w} by ${h}`} className="btn btn-secondary widget-size-button" onClick={() => setOpen(!open)} type="button">
        {w} × {h}
      </button>
      {open ? (
        <span className="widget-size-board" role="group" aria-label={`${label} size`}>
          {Array.from({ length: boardSize * boardSize }, (_, index) => {
            const column = (index % boardSize) + 1;
            const row = Math.floor(index / boardSize) + 1;
            return (
              <button
                aria-label={`${column} by ${row}`}
                aria-pressed={column === w && row === h}
                className={column <= w && row <= h ? "covered" : undefined}
                key={index}
                onClick={() => { onChange(column, row); setOpen(false); }}
                type="button"
              />
            );
          })}
        </span>
      ) : null}
    </span>
  );
}

function BoardPreview({ layout, orientation }: { layout: DashboardLayout; orientation: Orientation }) {
  const { placed } = packLayout(layout);
  return (
    <div aria-label={`${orientationLabel[orientation]} dashboard preview`} className={`dashboard-preview ${orientation}`} role="img">
      {placed.map((placement) => (
        <span
          className={`dashboard-preview-widget preview-${placement.id}`}
          key={placement.id}
          style={{ "--x": placement.x + 1, "--y": placement.y + 1, "--w": placement.w, "--h": placement.h } as CSSProperties}
        >
          {widgetInfo[placement.id].icon}
          <span>{widgetInfo[placement.id].label}</span>
        </span>
      ))}
    </div>
  );
}

/**
 * Arranging the Today board lives here rather than on the dashboard, which
 * stays free of editing controls. Each orientation has its own layout.
 */
export function DashboardSettings() {
  const current = useOrientation();
  const [chosen, setChosen] = useState<Orientation | null>(null);
  const orientation = chosen ?? current;
  const layout = useDashboardLayout(orientation);
  const { overflow, emptyCells } = packLayout(layout);
  const update = (next: DashboardLayout | null) => saveLayout(orientation, next);

  return (
    <SettingsCard
      className="dashboard-settings"
      description="Arrange the Today board on this device. It always fits the screen."
      icon={<LayoutGrid size={20} />}
      title="Dashboard"
      titleId="dashboard-settings-title"
    >
      <div className="segmented" role="group" aria-label="Layout for">
        {orientations.map((value) => (
          <button aria-pressed={orientation === value} key={value} onClick={() => setChosen(value)} type="button">
            {orientationLabel[value]}
          </button>
        ))}
      </div>
      <BoardPreview layout={layout} orientation={orientation} />
      {overflow.length ? (
        <p className="settings-warning" role="status">
          No room for {overflow.map((placement) => widgetInfo[placement.id].label).join(" and ")}. Make a widget smaller.
        </p>
      ) : emptyCells ? (
        <p className="settings-footnote">{emptyCells} empty {emptyCells === 1 ? "cell" : "cells"} left on the board.</p>
      ) : null}
      <ul className="dashboard-widget-rows">
        {layout.map((placement, index) => {
          const { label, icon } = widgetInfo[placement.id];
          return (
            <li className={placement.hidden ? "hidden-widget" : undefined} key={placement.id}>
              <span className="dashboard-widget-name">{icon}{label}</span>
              <span className="dashboard-widget-controls">
                <button aria-label={`Move ${label} earlier`} className="icon-btn" disabled={index === 0} onClick={() => update(stepWidget(layout, placement.id, -1))} type="button">
                  <ChevronUp size={18} aria-hidden="true" />
                </button>
                <button aria-label={`Move ${label} later`} className="icon-btn" disabled={index === layout.length - 1} onClick={() => update(stepWidget(layout, placement.id, 1))} type="button">
                  <ChevronDown size={18} aria-hidden="true" />
                </button>
                <SizePicker h={placement.h} label={label} onChange={(w, h) => update(resizeWidget(layout, placement.id, w, h))} w={placement.w} />
                <button
                  aria-checked={!placement.hidden}
                  aria-label={`Show ${label}`}
                  className="switch"
                  onClick={() => update(setWidgetHidden(layout, placement.id, !placement.hidden))}
                  role="switch"
                  type="button"
                />
              </span>
            </li>
          );
        })}
      </ul>
      <div className="settings-actions">
        <button className="btn btn-ghost" disabled={isDefaultLayout(layout, orientation)} onClick={() => update(null)} type="button">
          <RotateCcw size={16} aria-hidden="true" />Reset {orientationLabel[orientation].toLowerCase()} layout
        </button>
      </div>
    </SettingsCard>
  );
}
