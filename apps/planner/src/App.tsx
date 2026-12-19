import { useState } from "react";
import { useDebugChange, useDebugMount } from "./lib/debug";
import { CalendarDays, CircleCheckBig, House, Settings2, ShoppingBasket, UtensilsCrossed } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Navigate, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { CalendarPage } from "./features/calendar/CalendarPage";
import { EventEditor } from "./features/calendar/EventEditor";
import { GoogleReturnToast } from "./features/calendar/GoogleReturnToast";
import { useCalendarReplica } from "./features/calendar/CalendarReplicaContext";
import { QuickCapture } from "./features/dashboard/QuickCapture";
import type { CaptureKind } from "./features/dashboard/QuickCapture";
import { WallDisplay } from "./features/display/WallDisplay";
import { useHousehold } from "./features/household/HouseholdContext";
import { MealsPage } from "./features/meals/MealsPage";
import { RecipeEditPage } from "./features/meals/RecipeEditPage";
import { SettingsPage } from "./features/settings/SettingsPage";
import { ShoppingItemEditor } from "./features/shopping/ShoppingItemEditor";
import { ShoppingPage } from "./features/shopping/ShoppingPage";
import { ShareTarget } from "./features/shopping/ShareTarget";
import { NewTaskShortcut } from "./features/shell/NewTaskShortcut";
import { TaskEditor } from "./features/tasks/TaskEditor";
import { TasksPage } from "./features/tasks/TasksPage";
import { TodayPage } from "./features/today/TodayPage";
import { ToastProvider } from "./components/Toast";
import { useAppearance } from "./features/shell/appearance";
import { zonedParts } from "./lib/time";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  match?: string[];
}

const navigation: NavItem[] = [
  { to: "/", label: "Today", icon: House },
  { to: "/calendar", label: "Calendar", icon: CalendarDays },
  { to: "/tasks", label: "Tasks", icon: CircleCheckBig, match: ["/tasks"] },
  { to: "/shopping", label: "Shopping", icon: ShoppingBasket },
  { to: "/meals", label: "Meals", icon: UtensilsCrossed },
  { to: "/settings", label: "Settings", icon: Settings2 },
];

function PrimaryNavigation({ onCapture }: { onCapture: (kind: CaptureKind) => void }) {
  const { pathname } = useLocation();
  return (
    <nav className="app-nav" aria-label="Primary navigation">
      <div className="nav-brand" aria-hidden="true">
        <img src="/homebase-mark.svg" alt="" />
      </div>
      <QuickCapture onSelect={onCapture} />
      <div className="nav-items">
        {navigation.map(({ to, label, icon: Icon, match }) => {
          const active = match ? match.some((path) => pathname.startsWith(path)) : undefined;
          return (
            <NavLink
              aria-current={active ? "page" : undefined}
              className={({ isActive }) => `nav-link nav-${label.toLowerCase()}${(active ?? isActive) ? " active" : ""}`}
              end={to === "/"}
              key={to}
              to={to}
            >
              <span className="nav-icon"><Icon size={24} strokeWidth={1.9} aria-hidden="true" /></span>
              <span className="nav-label">{label}</span>
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}

export function App() {
  const location = useLocation();
  const { household } = useHousehold();
  const { refresh: refreshCalendar } = useCalendarReplica();
  const [capture, setCapture] = useState<CaptureKind | null>(null);
  useAppearance();
  useDebugMount("App");
  useDebugChange("route", location.pathname + location.search);

  return (
    <ToastProvider>
      <div className="app-shell">
        <PrimaryNavigation onCapture={setCapture} />
        <main className="app-main">
          <WallDisplay />
          <Routes>
            <Route path="/" element={<TodayPage />} />
            <Route path="/calendar" element={<CalendarPage key={location.search} />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/tasks" element={<TasksPage key={location.search} />} />
            <Route path="/reminders" element={<Navigate replace to="/tasks" />} />
            <Route path="/shopping" element={<ShoppingPage />} />
            <Route path="/meals" element={<MealsPage tab="plan" />} />
            <Route path="/meals/recipes" element={<MealsPage tab="recipes" />} />
            <Route path="/meals/recipes/new" element={<RecipeEditPage />} />
            <Route path="/meals/recipes/:id/edit" element={<RecipeEditPage />} />
            <Route path="/share" element={<ShareTarget key={location.search} />} />
            <Route path="*" element={<Navigate replace to="/" />} />
          </Routes>
        </main>
        {capture === "task" ? <TaskEditor onClose={() => setCapture(null)} /> : null}
        <NewTaskShortcut />
        <GoogleReturnToast />
        {capture === "shopping" ? <ShoppingItemEditor onClose={() => setCapture(null)} /> : null}
        {capture === "event" ? (
          <EventEditor
            onClose={() => setCapture(null)}
            onSaved={() => { void refreshCalendar(); }}
            selectedDate={zonedParts(new Date(), household?.timezone ?? "Australia/Sydney").date}
          />
        ) : null}
      </div>
    </ToastProvider>
  );
}
