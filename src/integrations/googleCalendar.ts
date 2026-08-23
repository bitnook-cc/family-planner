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
  canManageCalendars?: boolean;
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
  localColour?: string;
}

export interface GoogleCalendarEventsResult {
  calendarId: string;
  timeZone: string;
  events: GoogleCalendarEvent[];
}

export interface CreateGoogleCalendarEventInput {
  summary: string;
  location?: string;
  profileIds: string[];
  allDay: boolean;
  start: string;
  end: string;
}

type CalendarAction =
  | "connect"
  | "disconnect"
  | "list"
  | "setDefault"
  | "create"
  | "events"
  | "createEvent"
  | "setEventColour";

async function invokeCalendar<T>(action: CalendarAction, input: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error("Supabase is not configured");
  const { data, error } = await supabase.functions.invoke<T>("google-calendar", {
    body: { action, ...input },
  });
  if (error) throw error;
  if (!data) throw new Error("The Calendar service returned no data");
  return data;
}

export function getGoogleCalendarStatus(householdId: string) {
  return invokeCalendar<GoogleCalendarStatus>("list", { householdId });
}

export async function beginGoogleCalendarConnection(householdId: string) {
  const data = await invokeCalendar<{ authorizationUrl: string }>("connect", { householdId });
  window.location.assign(data.authorizationUrl);
}

export function disconnectGoogleCalendar(householdId: string) {
  return invokeCalendar<GoogleCalendarStatus>("disconnect", { householdId });
}

export function setDefaultGoogleCalendar(householdId: string, calendarId: string) {
  return invokeCalendar<GoogleCalendarStatus>("setDefault", { householdId, calendarId });
}

export function createHouseholdGoogleCalendar(householdId: string, summary: string) {
  return invokeCalendar<GoogleCalendarStatus>("create", { householdId, summary });
}

export function getGoogleCalendarEvents(householdId: string, timeMin: string, timeMax: string) {
  return invokeCalendar<GoogleCalendarEventsResult>("events", { householdId, timeMin, timeMax });
}

export function createGoogleCalendarEvent(
  householdId: string,
  input: CreateGoogleCalendarEventInput,
) {
  return invokeCalendar<{ event: GoogleCalendarEvent }>("createEvent", { householdId, ...input });
}

export function setGoogleCalendarEventColour(
  householdId: string,
  eventId: string,
  colour: string | null,
) {
  return invokeCalendar<{ saved: boolean }>("setEventColour", { householdId, eventId, colour });
}
