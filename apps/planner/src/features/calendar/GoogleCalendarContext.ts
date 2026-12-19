import { createContext, useContext } from "react";
import type { GoogleCalendarOptionChanges, GoogleCalendarStatus } from "../../integrations/googleCalendar";

export type CalendarConnectionState = "idle" | "loading" | "ready" | "error";

export interface GoogleCalendarContextValue {
  state: CalendarConnectionState;
  connection: GoogleCalendarStatus | null;
  error: string | null;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  createCalendar: (summary: string) => Promise<void>;
  refresh: () => Promise<void>;
  selectDefault: (calendarId: string) => Promise<void>;
  setOptions: (options: GoogleCalendarOptionChanges) => Promise<void>;
}

export const GoogleCalendarContext = createContext<GoogleCalendarContextValue>({
  state: "idle",
  connection: null,
  error: null,
  connect: async () => undefined,
  disconnect: async () => undefined,
  createCalendar: async () => undefined,
  refresh: async () => undefined,
  selectDefault: async () => undefined,
  setOptions: async () => undefined,
});

export function useGoogleCalendar() {
  return useContext(GoogleCalendarContext);
}
