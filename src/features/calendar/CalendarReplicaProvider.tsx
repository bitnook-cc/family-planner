import { demoCalendarSnapshot, demoDataEnabled } from "../../data/demoData";
import { debugCaller, debugLog, useDebugChange, useDebugMount } from "../../lib/debug";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { getGoogleCalendarEvents } from "../../integrations/googleCalendar";
import { supabase } from "../../integrations/supabase/client";
import { useAuth } from "../auth/AuthContext";
import { useHousehold } from "../household/HouseholdContext";
import {
  CalendarReplicaContext,
  replicaWindowContains,
} from "./CalendarReplicaContext";
import type {
  CalendarReplicaContextValue,
  CalendarReplicaSnapshot,
  CalendarReplicaState,
} from "./CalendarReplicaContext";
import { readCalendarReplica, writeCalendarReplica } from "./calendarReplicaStorage";
import { useGoogleCalendar } from "./GoogleCalendarContext";

/**
 * Fallback poll. Changes normally arrive within seconds: Google push
 * notifications bump `calendar_sync_signals`, which clients hear via Realtime.
 */
export const CALENDAR_SYNC_INTERVAL_MS = 15 * 60_000;
/** Google often sends several notifications for one edit; sync once. */
export const CALENDAR_SIGNAL_DEBOUNCE_MS = 1_000;
const MAX_REPLICA_WINDOWS = 4;

interface SyncRange {
  timeMin: string;
  timeMax: string;
}

function rollingSyncRange(now = new Date()): SyncRange {
  const timeMin = new Date(now);
  timeMin.setHours(0, 0, 0, 0);
  timeMin.setDate(timeMin.getDate() - 14);
  const timeMax = new Date(timeMin);
  timeMax.setDate(timeMax.getDate() + 92);
  return { timeMin: timeMin.toISOString(), timeMax: timeMax.toISOString() };
}

function currentReplica(
  snapshot: CalendarReplicaSnapshot | null,
  householdId: string,
  calendarId: string,
) {
  return snapshot?.householdId === householdId && snapshot.calendarId === calendarId
    ? snapshot
    : null;
}

export function CalendarReplicaProvider({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const { household } = useHousehold();
  const { connection, refresh: refreshConnection } = useGoogleCalendar();
  const calendarId = connection?.defaultCalendarId ? connection.replicaKey ?? connection.defaultCalendarId : null;
  const scopeKey = status === "signedIn" && household && calendarId
    ? `${household.id}:${calendarId}`
    : null;
  const scopeKeyRef = useRef(scopeKey);
  const snapshotRef = useRef<CalendarReplicaSnapshot | null>(null);
  const activeRangeRef = useRef<SyncRange | null>(null);
  const inFlightRef = useRef(new Map<string, Promise<void>>());
  const reconnectNeededRef = useRef<string | null>(null);
  const [reconnectNeeded, setReconnectNeeded] = useState(false);
  const [snapshot, setSnapshot] = useState<CalendarReplicaSnapshot | null>(null);
  const [state, setState] = useState<CalendarReplicaState>(
    status === "unconfigured" ? "ready" : "idle",
  );
  const [error, setError] = useState<string | null>(null);

  const remember = useCallback((next: CalendarReplicaSnapshot) => {
    snapshotRef.current = next;
    setSnapshot(next);
  }, []);

  const syncRange = useCallback(async (
    range: SyncRange,
    showLoadingWithoutReplica = false,
    force = false,
  ) => {
    if (!scopeKey || !household || !calendarId) return;
    // While Google access needs reconnecting every call fails the same way:
    // only the initial sync or an explicit refresh may try again.
    if (reconnectNeededRef.current && !force) {
      debugLog("calendar-sync", "skipped: Google Calendar needs reconnecting");
      return;
    }
    const requestScope = scopeKey;
    const requestKey = `${requestScope}:${range.timeMin}:${range.timeMax}`;
    const existing = inFlightRef.current.get(requestKey);
    if (existing) return existing;

    const operation = (async () => {
      const available = currentReplica(snapshotRef.current, household.id, calendarId);
      if (showLoadingWithoutReplica && !available?.windows.length) setState("loading");
      setError(null);

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setState("offline");
        setError(available?.windows.length
          ? "Offline: showing the last synced Google Calendar events."
          : "Offline: no synced Google Calendar events are available yet.");
        return;
      }

      try {
        const result = await getGoogleCalendarEvents(
          household.id,
          range.timeMin,
          range.timeMax,
        );
        if (scopeKeyRef.current !== requestScope) return;

        if (result.calendarId !== calendarId) {
          debugLog("calendar-sync", "replica key mismatch: refreshing calendar status", { server: result.calendarId, local: calendarId });
          await refreshConnection();
          return;
        }

        const syncedAt = new Date().toISOString();
        const latest = currentReplica(snapshotRef.current, household.id, calendarId);
        const next: CalendarReplicaSnapshot = {
          version: 1,
          householdId: household.id,
          calendarId: result.calendarId,
          syncedAt,
          windows: [
            {
              timeMin: range.timeMin,
              timeMax: range.timeMax,
              timeZone: result.timeZone,
              events: result.events,
              syncedAt,
            },
            ...(latest?.windows ?? []).filter(
              (window) => window.timeMin !== range.timeMin || window.timeMax !== range.timeMax,
            ),
          ].slice(0, MAX_REPLICA_WINDOWS),
        };
        reconnectNeededRef.current = null;
        setReconnectNeeded(false);
        remember(next);
        await writeCalendarReplica(next);
        if (scopeKeyRef.current !== requestScope) return;
        setState("ready");
        setError(null);
      } catch (caught) {
        debugLog("calendar-sync", "sync failed", caught instanceof Error ? caught.message : String(caught));
        if (scopeKeyRef.current !== requestScope) return;
        const cached = currentReplica(snapshotRef.current, household.id, calendarId);
        // The server explains expired Google access ("…choose Reconnect"); show that as is.
        const reconnect = caught instanceof Error && caught.message.includes("Reconnect") ? caught.message : null;
        reconnectNeededRef.current = reconnect;
        setReconnectNeeded(Boolean(reconnect));
        setState(cached?.windows.length ? "offline" : "error");
        setError(reconnect ?? (cached?.windows.length
          ? "Calendar sync failed: showing the last synced events."
          : "Google Calendar events could not be synced."));
      }
    })();

    inFlightRef.current.set(requestKey, operation);
    try {
      await operation;
    } finally {
      inFlightRef.current.delete(requestKey);
    }
  }, [calendarId, household, refreshConnection, remember, scopeKey]);

  const ensureRange = useCallback(async (timeMin: string, timeMax: string) => {
    debugLog("calendar-sync", "ensureRange", { timeMin, timeMax, caller: debugCaller() });
    activeRangeRef.current = { timeMin, timeMax };
    const available = snapshotRef.current;
    if (available?.windows.some((window) => replicaWindowContains(window, timeMin, timeMax))) {
      return;
    }
    // Never the full-screen loader here: views call this on mount, and
    // unmounting them behind a spinner would make them call it again.
    await syncRange({ timeMin, timeMax });
  }, [syncRange]);

  const refresh = useCallback(async () => {
    await syncRange(activeRangeRef.current ?? rollingSyncRange(), false, true);
  }, [syncRange]);

  const backgroundSync = useCallback(async () => {
    const rolling = rollingSyncRange();
    await syncRange(rolling);
    const active = activeRangeRef.current;
    if (active && (active.timeMin < rolling.timeMin || active.timeMax > rolling.timeMax)) {
      await syncRange(active);
    }
  }, [syncRange]);

  useEffect(() => {
    scopeKeyRef.current = scopeKey;
  }, [scopeKey]);

  // A new calendar status (for example after Reconnect) may have fixed access.
  useEffect(() => {
    reconnectNeededRef.current = null;
  }, [connection]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(async () => {
      if (!active) return;
      if (!scopeKey || !household || !calendarId) {
        snapshotRef.current = null;
        setSnapshot(null);
        setError(null);
        setState(status === "unconfigured" ? "ready" : "idle");
        return;
      }

      const requestScope = scopeKey;
      debugLog("calendar-sync", "initial sync for scope", { scopeKey, calendarId });
      snapshotRef.current = null;
      activeRangeRef.current = null;
      setSnapshot(null);
      setError(null);
      setState("loading");

      const cached = await readCalendarReplica(household.id);
      if (!active || scopeKeyRef.current !== requestScope) return;
      if (cached?.calendarId === calendarId) {
        remember(cached);
        setState("ready");
      }
      await syncRange(rollingSyncRange(), !cached?.windows.length, true);
    });

    return () => {
      active = false;
    };
  }, [calendarId, household, remember, scopeKey, status, syncRange]);

  useEffect(() => {
    if (!scopeKey) return;
    const syncNow = (event?: Event) => {
      debugLog("calendar-sync", `background sync on ${event?.type ?? "fallback timer"}`);
      void backgroundSync();
    };
    const syncWhenVisible = () => {
      if (document.visibilityState === "visible") syncNow();
    };
    const interval = window.setInterval(() => syncNow(), CALENDAR_SYNC_INTERVAL_MS);
    window.addEventListener("focus", syncNow);
    window.addEventListener("online", syncNow);
    document.addEventListener("visibilitychange", syncWhenVisible);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", syncNow);
      window.removeEventListener("online", syncNow);
      document.removeEventListener("visibilitychange", syncWhenVisible);
    };
  }, [backgroundSync, scopeKey]);

  useEffect(() => {
    const client = supabase;
    if (!client || !scopeKey || !household) return;
    let timer: number | undefined;
    const syncSoon = () => {
      window.clearTimeout(timer);
      debugLog("calendar-sync", "realtime change signal received");
      timer = window.setTimeout(() => void backgroundSync(), CALENDAR_SIGNAL_DEBOUNCE_MS);
    };
    const channel = client.channel(`calendar-sync:${household.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "calendar_sync_signals", filter: `household_id=eq.${household.id}` },
        syncSoon,
      )
      .subscribe();
    return () => {
      window.clearTimeout(timer);
      void client.removeChannel(channel);
    };
  }, [backgroundSync, household, scopeKey]);

  const demoSnapshot = useMemo(
    () => status === "unconfigured" && demoDataEnabled && household
      ? demoCalendarSnapshot(household.id, household.timezone)
      : null,
    [household, status],
  );

  useDebugMount("CalendarReplicaProvider");
  useDebugChange("calendar-sync.state", state);
  useDebugChange("calendar-sync.scope", scopeKey);

  const value = useMemo<CalendarReplicaContextValue>(() => {
    if (demoSnapshot) {
      return { state: "ready", snapshot: demoSnapshot, hasReplica: true, error: null, reconnectNeeded: false, ensureRange, refresh };
    }
    const scopedSnapshot = household && calendarId
      ? currentReplica(snapshot, household.id, calendarId)
      : null;
    const visibleState = scopeKey && !scopedSnapshot && state === "ready"
      ? "loading"
      : state;
    return {
      state: visibleState,
      snapshot: scopedSnapshot,
      hasReplica: Boolean(scopedSnapshot?.windows.length),
      error,
      reconnectNeeded,
      ensureRange,
      refresh,
    };
  }, [calendarId, demoSnapshot, ensureRange, error, household, reconnectNeeded, refresh, scopeKey, snapshot, state]);

  return (
    <CalendarReplicaContext.Provider value={value}>
      {children}
    </CalendarReplicaContext.Provider>
  );
}
