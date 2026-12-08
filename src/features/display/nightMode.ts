import { useEffect, useState } from "react";
import { readLocal, writeLocal } from "../../lib/localCache";

export type NightStyle = "dim" | "clock";

export interface NightModeSettings {
  enabled: boolean;
  start: string;
  end: string;
  style: NightStyle;
}

export const defaultNightMode: NightModeSettings = { enabled: false, start: "21:30", end: "06:30", style: "dim" };
export const nightWakeMs = 2 * 60_000;

const key = "homebase:wall-night:v1";
const changed = "homebase:wall-night-change";
const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

export function readNightMode(): NightModeSettings {
  const stored = readLocal<Partial<NightModeSettings>>(key);
  if (!stored || typeof stored !== "object") return defaultNightMode;
  return {
    enabled: stored.enabled === true,
    start: typeof stored.start === "string" && timePattern.test(stored.start) ? stored.start : defaultNightMode.start,
    end: typeof stored.end === "string" && timePattern.test(stored.end) ? stored.end : defaultNightMode.end,
    style: stored.style === "clock" ? "clock" : "dim",
  };
}

export function saveNightMode(settings: NightModeSettings) {
  writeLocal(key, settings);
  window.dispatchEvent(new Event(changed));
}

export function useNightModeSettings() {
  const [settings, setSettings] = useState(readNightMode);
  useEffect(() => {
    const update = () => setSettings(readNightMode());
    window.addEventListener(changed, update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener(changed, update);
      window.removeEventListener("storage", update);
    };
  }, []);
  return settings;
}

/**
 * Whether "HH:MM" falls in the night window [start, end). Handles windows that
 * cross midnight (21:30–06:30) as well as same-day ones (13:00–15:00).
 * Equal start and end means no window.
 */
export function inNightWindow(time: string, start: string, end: string) {
  if (start === end) return false;
  return start < end ? time >= start && time < end : time >= start || time < end;
}

/** True once midnight has passed inside the window, so "tomorrow morning" is today. */
export function pastMidnight(time: string, start: string, end: string) {
  return inNightWindow(time, start, end) && start > end && time < end;
}

/**
 * Small, slow drift for the night clock so no pixel stays lit in the same
 * place (burn-in). Deterministic per minute; returns offsets in percent of the
 * available travel (-1..1).
 */
export function driftOffset(minuteOfDay: number) {
  const wave = (n: number, period: number) => Math.sin((n / period) * Math.PI * 2);
  return {
    x: Math.round(wave(minuteOfDay, 37) * 100) / 100,
    y: Math.round(wave(minuteOfDay + 11, 23) * 100) / 100,
  };
}
