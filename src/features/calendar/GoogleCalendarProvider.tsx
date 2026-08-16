import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  beginGoogleCalendarConnection,
  createHouseholdGoogleCalendar,
  getGoogleCalendarStatus,
  setDefaultGoogleCalendar,
} from "../../integrations/googleCalendar";
import type { GoogleCalendarStatus } from "../../integrations/googleCalendar";
import { useAuth } from "../auth/AuthContext";
import { GoogleCalendarContext } from "./GoogleCalendarContext";
import type {
  CalendarConnectionState,
  GoogleCalendarContextValue,
} from "./GoogleCalendarContext";

export function GoogleCalendarProvider({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const [state, setState] = useState<CalendarConnectionState>("idle");
  const [connection, setConnection] = useState<GoogleCalendarStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (status !== "signedIn") return;
    setState("loading");
    setError(null);
    try {
      setConnection(await getGoogleCalendarStatus());
      setState("ready");
    } catch {
      setError("Google Calendar status could not be loaded.");
      setState("error");
    }
  }, [status]);

  useEffect(() => {
    if (status !== "signedIn") return;
    let active = true;
    void getGoogleCalendarStatus()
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
  }, [status]);

  const value = useMemo<GoogleCalendarContextValue>(
    () => ({
      state,
      connection,
      error,
      connect: async () => {
        setError(null);
        await beginGoogleCalendarConnection();
      },
      createCalendar: async (summary: string) => {
        setError(null);
        setConnection(await createHouseholdGoogleCalendar(summary));
        setState("ready");
      },
      refresh,
      selectDefault: async (calendarId: string) => {
        setError(null);
        setConnection(await setDefaultGoogleCalendar(calendarId));
        setState("ready");
      },
    }),
    [connection, error, refresh, state],
  );

  return (
    <GoogleCalendarContext.Provider value={value}>{children}</GoogleCalendarContext.Provider>
  );
}
