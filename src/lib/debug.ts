/**
 * Opt-in diagnostics for tracking down reload and refetch loops.
 *
 * Turn on with `?debug=1` (or `?debug=0` to turn off) — the choice is kept
 * in localStorage for this device. While on, every Supabase request, auth
 * event, provider mount, state change and page load is recorded in a ring
 * buffer, echoed to the console, shown in a small overlay, and exposed as
 * `window.homebaseDebug` (`dump()`, `summary()`, `clear()`, `copy()`).
 * Nothing is recorded or sent anywhere when it is off.
 */
import { useEffect, useRef } from "react";

const storageKey = "homebase:debug";
const loadsKey = "homebase:debug:loads";
const maxEntries = 1000;

export interface DebugEntry {
  at: number;
  category: string;
  message: string;
  data?: unknown;
}

type Listener = () => void;

function readFlag() {
  if (typeof window === "undefined") return false;
  try {
    const param = new URLSearchParams(window.location.search).get("debug");
    if (param === "1") localStorage.setItem(storageKey, "1");
    if (param === "0") localStorage.removeItem(storageKey);
    return localStorage.getItem(storageKey) === "1";
  } catch {
    return false;
  }
}

export const debugEnabled = readFlag();

const entries: DebugEntry[] = [];
const listeners = new Set<Listener>();
const startedAt = typeof performance !== "undefined" ? performance.timeOrigin : Date.now();

export function debugLog(category: string, message: string, data?: unknown) {
  if (!debugEnabled) return;
  const entry: DebugEntry = { at: Date.now(), category, message, data };
  entries.push(entry);
  if (entries.length > maxEntries) entries.splice(0, entries.length - maxEntries);
  const seconds = ((entry.at - startedAt) / 1000).toFixed(2).padStart(7);
  console.debug(`[homebase +${seconds}s] ${category}: ${message}`, ...(data === undefined ? [] : [data]));
  listeners.forEach((listener) => listener());
}

export function debugEntries() {
  return entries;
}

export function subscribeDebug(listener: Listener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Counts per "category: message" over the last `windowMs`, busiest first. */
export function debugSummary(windowMs = 60_000) {
  const since = Date.now() - windowMs;
  const counts = new Map<string, number>();
  for (const entry of entries) {
    if (entry.at < since) continue;
    const key = `${entry.category}: ${entry.message}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([key, count]) => ({ key, count }));
}

/** Entries of one category in the last `windowMs`. */
export function debugCount(category: string, windowMs = 60_000) {
  const since = Date.now() - windowMs;
  return entries.filter((entry) => entry.category === category && entry.at >= since).length;
}

export function debugDump() {
  const loads = readLoads();
  return JSON.stringify({
    userAgent: navigator.userAgent,
    url: location.pathname + location.search,
    standalone: window.matchMedia?.("(display-mode: standalone)").matches ?? false,
    pageLoads: loads.map((at) => new Date(at).toISOString()),
    entries: entries.map((entry) => ({
      at: new Date(entry.at).toISOString(),
      category: entry.category,
      message: entry.message,
      ...(entry.data === undefined ? {} : { data: entry.data }),
    })),
  }, null, 2);
}

function readLoads(): number[] {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(loadsKey) ?? "[]") as unknown;
    return Array.isArray(parsed) ? parsed.filter((value): value is number => typeof value === "number") : [];
  } catch {
    return [];
  }
}

/** Logs when a component mounts and unmounts, with a running mount count. */
const mountCounts = new Map<string, number>();
export function useDebugMount(name: string) {
  useEffect(() => {
    if (!debugEnabled) return;
    const count = (mountCounts.get(name) ?? 0) + 1;
    mountCounts.set(name, count);
    debugLog("mount", `${name} mounted (#${count})`);
    return () => debugLog("mount", `${name} unmounted`);
  }, [name]);
}

/** Logs every change of a value (state, status, key) after the first render. */
export function useDebugChange(name: string, value: unknown) {
  const previous = useRef<unknown>(undefined);
  const first = useRef(true);
  useEffect(() => {
    if (!debugEnabled) return;
    if (first.current) {
      first.current = false;
      previous.current = value;
      debugLog("state", `${name} = ${describe(value)}`);
      return;
    }
    if (Object.is(previous.current, value)) return;
    debugLog("state", `${name}: ${describe(previous.current)} → ${describe(value)}`);
    previous.current = value;
  }, [name, value]);
}

function describe(value: unknown) {
  if (value === null || value === undefined) return String(value);
  if (typeof value === "string") return value.length > 60 ? `${value.slice(0, 57)}…` : value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "(object)";
}

/** Short call-site hint for "who triggered this?" questions. */
export function debugCaller() {
  if (!debugEnabled) return undefined;
  const stack = new Error().stack?.split("\n").slice(3, 7) ?? [];
  return stack.map((line) => line.trim().replace(/^at\s+/, "").replace(/\(?https?:\/\/[^/]+/, "(")).join(" ← ");
}

/**
 * `fetch` wrapper for the Supabase client: logs method, path, edge-function
 * action, status and duration. Never logs headers or bodies beyond `action`.
 */
export function debugFetch(input: RequestInfo | URL, init?: RequestInit) {
  const started = performance.now();
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  const method = init?.method ?? (input instanceof Request ? input.method : "GET");
  let action: string | undefined;
  if (typeof init?.body === "string" && url.pathname.includes("/functions/")) {
    try { action = (JSON.parse(init.body) as { action?: string }).action; } catch { /* not JSON */ }
  }
  const label = `${method} ${url.pathname.replace(/^\/(rest|functions|auth)\/v1/, "$1")}${action ? ` [${action}]` : ""}`;
  return fetch(input, init).then(
    (response) => {
      debugLog("request", `${label} → ${response.status}`, { ms: Math.round(performance.now() - started) });
      return response;
    },
    (error: unknown) => {
      debugLog("request", `${label} → failed`, { ms: Math.round(performance.now() - started), error: String(error) });
      throw error;
    },
  );
}

function installGlobalHooks() {
  if (!debugEnabled || typeof window === "undefined") return;
  const loads = [...readLoads(), Date.now()].slice(-50);
  try { sessionStorage.setItem(loadsKey, JSON.stringify(loads)); } catch { /* storage full */ }
  const recent = loads.filter((at) => at > Date.now() - 60_000).length;
  const navigation = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
  debugLog("page", `load #${loads.length} this tab (${recent} in the last minute)`, {
    type: navigation?.type,
    url: location.pathname + location.search,
    serviceWorkerControlled: Boolean(navigator.serviceWorker?.controller),
  });

  window.addEventListener("focus", () => debugLog("window", "focus"));
  window.addEventListener("blur", () => debugLog("window", "blur"));
  window.addEventListener("online", () => debugLog("window", "online"));
  window.addEventListener("offline", () => debugLog("window", "offline"));
  window.addEventListener("pageshow", (event) => debugLog("window", `pageshow${event.persisted ? " (from bfcache)" : ""}`));
  window.addEventListener("beforeunload", () => debugLog("page", "unloading"));
  document.addEventListener("visibilitychange", () => debugLog("window", `visibility ${document.visibilityState}`));
  window.addEventListener("error", (event) => debugLog("error", event.message, { source: event.filename, line: event.lineno }));
  window.addEventListener("unhandledrejection", (event) => debugLog("error", "unhandled rejection", String(event.reason)));
  navigator.serviceWorker?.addEventListener("controllerchange", () => debugLog("service-worker", "controller changed (a new version took over; autoUpdate reloads now)"));

  Object.assign(window, {
    homebaseDebug: {
      entries: debugEntries,
      summary: debugSummary,
      dump: debugDump,
      clear: () => { entries.length = 0; listeners.forEach((listener) => listener()); },
      copy: () => navigator.clipboard.writeText(debugDump()),
    },
  });
}

installGlobalHooks();
