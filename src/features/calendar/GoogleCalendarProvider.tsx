import { useCallback, useEffect, useMemo, useState } from "react";
import { debugCaller, debugLog, useDebugChange, useDebugMount } from "../../lib/debug";
import { supabase } from "../../integrations/supabase/client";
import type { ReactNode } from "react";
import { readLocal, writeLocal } from "../../lib/localCache";
import {
  beginGoogleCalendarConnection,
  createHouseholdGoogleCalendar,
  disconnectGoogleCalendar,
  getGoogleCalendarStatus,
  requestTaskMirror,
  setDefaultGoogleCalendar,
  setGoogleCalendarOptions,
} from "../../integrations/googleCalendar";
import type { GoogleCalendarStatus } from "../../integrations/googleCalendar";
import { useAuth } from "../auth/AuthContext";
import { useHousehold } from "../household/HouseholdContext";
import { GoogleCalendarContext } from "./GoogleCalendarContext";
import { deleteCalendarReplica } from "./calendarReplicaStorage";
import type {
  CalendarConnectionState,
  GoogleCalendarContextValue,
} from "./GoogleCalendarContext";

/** Quiet period after a task change before the Homebase calendar is updated. */
export const TASK_MIRROR_DEBOUNCE_MS = 3_000;

export function GoogleCalendarProvider({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const { household, state: householdState } = useHousehold();
  const [state, setState] = useState<CalendarConnectionState>("idle");
  const [connection, setConnection] = useState<GoogleCalendarStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cacheKey = `homebase:calendar-setup:${user?.id}:${household?.id}`;

  const refresh = useCallback(async () => {
    if (status !== "signedIn" || !household) return;
    debugLog("calendar-status", "refresh", debugCaller());
    setState("loading");
    setError(null);
    try {
      const next = await getGoogleCalendarStatus(household.id);
      setConnection(next);
      writeLocal(cacheKey, next);
      setState("ready");
    } catch {
      setError("Google Calendar status could not be loaded.");
      setState("error");
    }
  }, [cacheKey, household, status]);

  useEffect(() => {
    if (status !== "signedIn" || householdState !== "ready" || !household) return;
    let active = true;
    const cached = readLocal<GoogleCalendarStatus>(cacheKey);
    void Promise.resolve().then(() => { if (active && cached) { setConnection(cached); setState("ready"); } });
    void getGoogleCalendarStatus(household.id)
      .then((result) => {
        if (!active) return;
        setConnection(result);
        writeLocal(cacheKey, result);
        setState("ready");
      })
      .catch(() => {
        if (!active) return;
        setError("Google Calendar status could not be loaded.");
        setState("error");
      });
    return () => {
      active = false;
    };
  }, [cacheKey, household, householdState, status]);

  useEffect(() => {
    const reload = (event?: Event) => {
      debugLog("calendar-status", `refresh on ${event?.type ?? "5-minute timer"}`);
      void refresh();
    };
    window.addEventListener("online", reload);
    window.addEventListener("focus", reload);
    const timer = window.setInterval(() => reload(), 5 * 60_000);
    return () => { window.removeEventListener("online", reload); window.removeEventListener("focus", reload); window.clearInterval(timer); };
  }, [refresh]);

  const taskMirror = Boolean(connection?.options?.taskMirror);
  useEffect(() => {
    const client = supabase;
    if (!client || !household || status !== "signedIn" || !taskMirror) return;
    let timer: number | undefined;
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void requestTaskMirror(household.id), TASK_MIRROR_DEBOUNCE_MS);
    };
    const channel = client.channel(`task-mirror:${household.id}`);
    for (const table of ["tasks", "task_profile_assignments", "task_completions"]) {
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table, filter: `household_id=eq.${household.id}` },
        schedule,
      );
    }
    channel.subscribe();
    return () => {
      window.clearTimeout(timer);
      void client.removeChannel(channel);
    };
  }, [household, status, taskMirror]);

  useDebugMount("GoogleCalendarProvider");
  useDebugChange("calendar-status.state", state);
  useDebugChange("calendar-status.error", error);
  useDebugChange("calendar-status.replicaKey", connection?.replicaKey ?? null);

  const value = useMemo<GoogleCalendarContextValue>(
    () => ({
      state,
      connection,
      error,
      connect: async () => {
        if (!household) throw new Error("Household is unavailable");
        setError(null);
        await beginGoogleCalendarConnection(household.id);
      },
      disconnect: async () => {
        if (!household) throw new Error("Household is unavailable");
        setError(null);
        const disconnected = await disconnectGoogleCalendar(household.id);
        await deleteCalendarReplica(household.id);
        setConnection(disconnected);
        writeLocal(cacheKey, disconnected);
        setState("ready");
      },
      createCalendar: async (summary: string) => {
        if (!household) throw new Error("Household is unavailable");
        setError(null);
        setConnection(await createHouseholdGoogleCalendar(household.id, summary));
        await refresh();
        setState("ready");
      },
      refresh,
      selectDefault: async (calendarId: string) => {
        if (!household) throw new Error("Household is unavailable");
        setError(null);
        setConnection(await setDefaultGoogleCalendar(household.id, calendarId));
        await refresh();
        setState("ready");
      },
      setOptions: async (options) => {
        if (!household) throw new Error("Household is unavailable");
        setError(null);
        await setGoogleCalendarOptions(household.id, options);
        const next = await getGoogleCalendarStatus(household.id);
        setConnection(next);
        writeLocal(cacheKey, next);
      },
    }),
    [cacheKey, connection, error, household, refresh, state],
  );

  return (
    <GoogleCalendarContext.Provider value={value}>{children}</GoogleCalendarContext.Provider>
  );
}
