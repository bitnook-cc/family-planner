import type { CSSProperties, ReactNode } from "react";
import { packLayout } from "./dashboardLayout";
import type { DashboardLayout, WidgetId } from "./dashboardLayout";

/**
 * The Today board. On tablets and larger the widgets sit at their packed
 * places on a 4 × 4 grid that fills the screen; on phones they stack in order.
 */
export function DashboardGrid({ layout, widgets }: { layout: DashboardLayout; widgets: Record<WidgetId, ReactNode> }) {
  const { placed } = packLayout(layout);
  return (
    <div className="dashboard-grid">
      {placed.map((placement) => (
        <div
          className="widget"
          data-widget={placement.id}
          key={placement.id}
          style={{ "--x": placement.x + 1, "--y": placement.y + 1, "--w": placement.w, "--h": placement.h } as CSSProperties}
        >
          {widgets[placement.id]}
        </div>
      ))}
    </div>
  );
}
