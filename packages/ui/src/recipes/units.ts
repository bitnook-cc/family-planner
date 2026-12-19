import { useSyncExternalStore } from "react";
import type { UnitSystem } from "@homebase/core";

// Each app keeps its own choice (they run on different origins).
const unitsKey = "homebase-recipes:units";
const changed = "homebase-recipes:preferences-changed";

function readUnitSystem(): UnitSystem {
  try {
    const stored = localStorage.getItem(unitsKey);
    return stored === "us" || stored === "original" ? stored : "metric";
  } catch {
    return "metric";
  }
}

export function setUnitSystem(system: UnitSystem) {
  try {
    if (system === "metric") localStorage.removeItem(unitsKey);
    else localStorage.setItem(unitsKey, system);
  } catch {
    // Storage blocked: the choice lasts for this visit only.
  }
  window.dispatchEvent(new Event(changed));
}

function subscribe(onChange: () => void) {
  const storage = (event: StorageEvent) => { if (event.key === unitsKey) onChange(); };
  window.addEventListener(changed, onChange);
  window.addEventListener("storage", storage);
  return () => {
    window.removeEventListener(changed, onChange);
    window.removeEventListener("storage", storage);
  };
}

/** The preferred units on this device; metric (SI) unless changed in Settings. */
export function useUnitSystem(): UnitSystem {
  return useSyncExternalStore(subscribe, readUnitSystem, () => "metric");
}
