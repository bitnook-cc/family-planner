import { useEffect, useState } from "react";
import { layoutChangedEvent, layoutStorageKey, loadLayout } from "./dashboardLayout";
import type { DashboardLayout, Orientation } from "./dashboardLayout";

const portraitQuery = "(orientation: portrait)";

export function useOrientation(): Orientation {
  const [portrait, setPortrait] = useState(() => typeof window.matchMedia === "function" && window.matchMedia(portraitQuery).matches);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(portraitQuery);
    const update = () => setPortrait(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return portrait ? "portrait" : "landscape";
}

/** The saved layout for an orientation, kept in step with Settings and other tabs. */
export function useDashboardLayout(orientation: Orientation): DashboardLayout {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const update = () => setVersion((value) => value + 1);
    const storage = (event: StorageEvent) => { if (event.key === layoutStorageKey(orientation)) update(); };
    window.addEventListener(layoutChangedEvent, update);
    window.addEventListener("storage", storage);
    return () => { window.removeEventListener(layoutChangedEvent, update); window.removeEventListener("storage", storage); };
  }, [orientation]);
  // `version` only forces a fresh read after a save.
  void version;
  return loadLayout(orientation);
}
