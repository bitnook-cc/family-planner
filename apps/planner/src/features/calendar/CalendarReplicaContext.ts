import { createContext, useContext } from "react";
import type { GoogleCalendarEvent } from "../../integrations/googleCalendar";

export type CalendarReplicaState = "idle" | "loading" | "ready" | "offline" | "error";

export interface CalendarReplicaWindow {
  timeMin: string;
  timeMax: string;
  timeZone: string;
  events: GoogleCalendarEvent[];
  syncedAt: string;
}

export interface CalendarReplicaSnapshot {
  version: 1;
  householdId: string;
  calendarId: string;
  windows: CalendarReplicaWindow[];
  syncedAt: string;
}

export interface CalendarReplicaContextValue {
  state: CalendarReplicaState;
  snapshot: CalendarReplicaSnapshot | null;
  hasReplica: boolean;
  error: string | null;
  /** Google refused the stored calendar access: an adult must reconnect. */
  reconnectNeeded: boolean;
  ensureRange: (timeMin: string, timeMax: string) => Promise<void>;
  refresh: () => Promise<void>;
}

export const CalendarReplicaContext = createContext<CalendarReplicaContextValue>({
  state: "idle",
  snapshot: null,
  hasReplica: false,
  error: null,
  reconnectNeeded: false,
  ensureRange: async () => undefined,
  refresh: async () => undefined,
});

export function useCalendarReplica() {
  return useContext(CalendarReplicaContext);
}

export function replicaWindowContains(
  window: CalendarReplicaWindow,
  timeMin: string,
  timeMax: string,
) {
  return window.timeMin <= timeMin && window.timeMax >= timeMax;
}
