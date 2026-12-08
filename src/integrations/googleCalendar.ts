import { supabase } from "./supabase/client";

export interface ConnectedCalendar {
  id: string;
  summary: string;
  accessRole: "freeBusyReader" | "reader" | "writer" | "owner";
  backgroundColor?: string;
  primary: boolean;
}

/** Household options for how Homebase uses Google Calendar on phones and watches. */
export interface GoogleCalendarOptions {
  /** Dated tasks are mirrored into the household's "Homebase" Google calendar. */
  taskMirror: boolean;
  /** Google Calendar settings page of the Homebase calendar, for sharing it. */
  mirrorCalendarUrl?: string;
  /** Events written from Homebase take the first assigned person's colour. */
  colourByPerson: boolean;
  /** Assigned adults with a linked Google account are added as guests. */
  inviteLinkedAdults: boolean;
}

export type GoogleCalendarOptionChanges = Partial<Pick<GoogleCalendarOptions, "taskMirror" | "colourByPerson" | "inviteLinkedAdults">>;

export interface GoogleCalendarStatus {
  options?: GoogleCalendarOptions;
  replicaKey?: string;
  connectionError?: string;
  sources?: (ConnectedCalendar & { profileIds: string[]; ownedConnection: boolean })[];
  connected: boolean;
  canManageCalendars?: boolean;
  email?: string;
  calendars: ConnectedCalendar[];
  defaultCalendarId?: string;
}

export interface GoogleCalendarEvent {
  calendarId?: string;
  calendarSummary?: string;
  accessRole?: string;
  mappedProfileIds?: string[];
  description?: string;
  etag?: string;
  recurrence?: string[];
  recurringEventId?: string;
  originalStartTime?: { date?: string; dateTime?: string; timeZone?: string };
  attendees?: { email?: string; displayName?: string; responseStatus?: string }[];
  hangoutLink?: string;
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
  calendarId?: string;
  description?: string;
  recurrence?: string[];
  operationId?: string;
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
  | "setEventColour"
  | "setOptions"
  | "mirrorTasks";

export async function invokeCalendar<T>(action: CalendarAction | "setSource" | "getEvent" | "updateEvent" | "deleteEvent", input: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error("Supabase is not configured");
  const { data, error } = await supabase.functions.invoke<T>("google-calendar", {
    body: { action, ...input },
  });
  if (error) {
    const context = "context" in error ? error.context : null;
    if (context instanceof Response) {
      const result = await context.json().catch(() => null) as { error?: string } | null;
      if (result?.error) throw new Error(result.error);
    }
    throw error;
  }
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
  calendarId?: string,
) {
  return invokeCalendar<{ saved: boolean }>("setEventColour", { householdId, eventId, colour, calendarId });
}

export function setGoogleCalendarOptions(householdId: string, options: GoogleCalendarOptionChanges) {
  return invokeCalendar<{ saved: boolean }>("setOptions", { householdId, ...options });
}

/**
 * Asks the server to bring the "Homebase" Google calendar in line with the
 * household's tasks. Fire-and-forget: the scheduled job retries anything missed.
 */
export function requestTaskMirror(householdId: string) {
  return invokeCalendar<{ skipped: boolean }>("mirrorTasks", { householdId })
    .then(() => undefined, () => undefined);
}
