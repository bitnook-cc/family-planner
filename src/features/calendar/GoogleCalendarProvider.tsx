import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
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
  const { status } = useAuth();
  const { household, state: householdState } = useHousehold();
  const [state, setState] = useState<CalendarConnectionState>("idle");
  const [connection, setConnection] = useState<GoogleCalendarStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (status !== "signedIn" || !household) return;
    setState("loading");
    setError(null);
    try {
      setConnection(await getGoogleCalendarStatus(household.id));
      setState("ready");
    } catch {
      setError("Google Calendar status could not be loaded.");
      setState("error");
    }
  }, [household, status]);

  useEffect(() => {
    if (status !== "signedIn" || householdState !== "ready" || !household) return;
    let active = true;
    void getGoogleCalendarStatus(household.id)
      .then((result) => {
        if (!active) return;
        setConnection(result);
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
  }, [household, householdState, status]);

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
        setState("ready");
      },
      createCalendar: async (summary: string) => {
        if (!household) throw new Error("Household is unavailable");
        setError(null);
        setConnection(await createHouseholdGoogleCalendar(household.id, summary));
        setState("ready");
      },
      refresh,
      selectDefault: async (calendarId: string) => {
        if (!household) throw new Error("Household is unavailable");
        setError(null);
        setConnection(await setDefaultGoogleCalendar(household.id, calendarId));
        setState("ready");
      },
    }),
    [connection, error, household, refresh, state],
  );

  return (
    <GoogleCalendarContext.Provider value={value}>{children}</GoogleCalendarContext.Provider>
  );
}
