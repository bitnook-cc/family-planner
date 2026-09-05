import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { readLocal, writeLocal } from "../../lib/localCache";
import {
  beginGoogleCalendarConnection,
  createHouseholdGoogleCalendar,
  disconnectGoogleCalendar,
  getGoogleCalendarStatus,
  setDefaultGoogleCalendar,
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

export function GoogleCalendarProvider({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const { household, state: householdState } = useHousehold();
  const [state, setState] = useState<CalendarConnectionState>("idle");
  const [connection, setConnection] = useState<GoogleCalendarStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cacheKey = `homebase:calendar-setup:${user?.id}:${household?.id}`;

  const refresh = useCallback(async () => {
    if (status !== "signedIn" || !household) return;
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
    const reload = () => void refresh();
    window.addEventListener("online", reload);
    window.addEventListener("focus", reload);
    const timer = window.setInterval(reload, 5 * 60_000);
    return () => { window.removeEventListener("online", reload); window.removeEventListener("focus", reload); window.clearInterval(timer); };
  }, [refresh]);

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
    }),
    [cacheKey, connection, error, household, refresh, state],
  );

  return (
    <GoogleCalendarContext.Provider value={value}>{children}</GoogleCalendarContext.Provider>
  );
}
