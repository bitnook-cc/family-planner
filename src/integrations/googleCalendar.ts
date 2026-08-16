import { supabase } from "./supabase/client";

export interface ConnectedCalendar {
  id: string;
  summary: string;
  accessRole: "freeBusyReader" | "reader" | "writer" | "owner";
  backgroundColor?: string;
  primary: boolean;
}

export interface GoogleCalendarStatus {
  connected: boolean;
  email?: string;
  calendars: ConnectedCalendar[];
  defaultCalendarId?: string;
}

export interface GoogleCalendarEvent {
  id: string;
  summary?: string;
  location?: string;
  htmlLink?: string;
  start: { date?: string; dateTime?: string; timeZone?: string };
  end: { date?: string; dateTime?: string; timeZone?: string };
  extendedProperties?: { shared?: Record<string, string> };
}

export interface GoogleCalendarEventsResult {
  calendarId: string;
  timeZone: string;
  events: GoogleCalendarEvent[];
}

type CalendarAction = "connect" | "list" | "setDefault" | "create" | "events";

async function invokeCalendar<T>(action: CalendarAction, input: Record<string, string> = {}): Promise<T> {
  if (!supabase) throw new Error("Supabase is not configured");
  const { data, error } = await supabase.functions.invoke<T>("google-calendar", {
    body: { action, ...input },
  });
  if (error) throw error;
  if (!data) throw new Error("The Calendar service returned no data");
  return data;
}

export function getGoogleCalendarStatus() {
  return invokeCalendar<GoogleCalendarStatus>("list");
}

export async function beginGoogleCalendarConnection() {
  const data = await invokeCalendar<{ authorizationUrl: string }>("connect");
  window.location.assign(data.authorizationUrl);
}

export function setDefaultGoogleCalendar(calendarId: string) {
  return invokeCalendar<GoogleCalendarStatus>("setDefault", { calendarId });
}

export function createHouseholdGoogleCalendar(summary: string) {
  return invokeCalendar<GoogleCalendarStatus>("create", { summary });
}

export function getGoogleCalendarEvents(timeMin: string, timeMax: string) {
  return invokeCalendar<GoogleCalendarEventsResult>("events", { timeMin, timeMax });
}
