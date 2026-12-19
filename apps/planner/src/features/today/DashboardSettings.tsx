import type { CSSProperties, ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { CalendarDays, CircleCheckBig, Clock, CloudSun, LayoutGrid, ShoppingBasket, UtensilsCrossed } from "lucide-react";
import { SettingsCard } from "../settings/SettingsCard";
import { useBoardSize, useDashboardLayout } from "./useDashboardLayout";
import type { WidgetId } from "./dashboardLayout";

const widgetInfo: Record<WidgetId, { label: string; icon: ReactNode }> = {
  calendar: { label: "Calendar", icon: <CalendarDays size={16} aria-hidden="true" /> },
  tasks: { label: "To do", icon: <CircleCheckBig size={16} aria-hidden="true" /> },
  shopping: { label: "Shopping", icon: <ShoppingBasket size={16} aria-hidden="true" /> },
  meals: { label: "Meals", icon: <UtensilsCrossed size={16} aria-hidden="true" /> },
  weather: { label: "Weather", icon: <CloudSun size={16} aria-hidden="true" /> },
  clock: { label: "Clock", icon: <Clock size={16} aria-hidden="true" /> },
};

/**
 * Arranging happens on the Today board itself, in customize mode; this card
 * shows the current layout and opens that mode, keeping the dashboard free of
 * editing controls the rest of the time.
 */
export function DashboardSettings() {
  const board = useBoardSize();
  const layout = useDashboardLayout(board);
  const navigate = useNavigate();
  return (
    <SettingsCard
      className="dashboard-settings"
      description={`Move, resize and add widgets on the Today board. Bigger screens get more cells; this screen has a ${board.cols} × ${board.rows} board, and each size keeps its own layout.`}
      icon={<LayoutGrid size={20} />}
      title="Dashboard"
      titleId="dashboard-settings-title"
    >
      <div
        aria-label={`Current ${board.cols} × ${board.rows} layout`}
        className="dashboard-preview"
        role="img"
        style={{ "--cols": board.cols, "--rows": board.rows, aspectRatio: `${board.cols * 3} / ${board.rows * 2}` } as CSSProperties}
      >
        {layout.map((placement) => (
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
      <div className="settings-actions">
        <button className="btn" onClick={() => navigate("/?customize")} type="button">
          <LayoutGrid size={17} aria-hidden="true" />Customize dashboard
        </button>
      </div>
    </SettingsCard>
  );
}
