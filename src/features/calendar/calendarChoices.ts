import { useCallback, useState } from "react";
import type { ConnectedCalendar, GoogleCalendarStatus } from "../../integrations/googleCalendar";
import { invokeCalendar } from "../../integrations/googleCalendar";
import { useHousehold } from "../household/HouseholdContext";
import { useGoogleCalendar } from "./GoogleCalendarContext";

const autoConnectKey = "homebase:calendar-auto-connect";

/**
 * Setup opens Google's calendar screen by itself once per tab. True when that
 * may happen now; it never happens again in this tab afterwards.
 */
export function claimCalendarAutoConnect() {
  try {
    if (sessionStorage.getItem(autoConnectKey)) return false;
    sessionStorage.setItem(autoConnectKey, "1");
  } catch {
    return false;
  }
  return true;
}

/** After a deliberate disconnect, setup must wait for a tap instead of reopening Google. */
export function suppressCalendarAutoConnect() {
  try {
    sessionStorage.setItem(autoConnectKey, "1");
  } catch {
    // Private mode without storage: auto-connect simply stays off.
  }
}

/** Calendars the connected adult may write to: candidates for the family calendar. */
export function writableCalendars(connection: GoogleCalendarStatus | null | undefined) {
  return connection?.calendars.filter((calendar) => calendar.accessRole === "writer" || calendar.accessRole === "owner") ?? [];
}

const familyName = /famil|home|house|haus|together|gezin|famille/i;

/** An existing calendar that already looks like the family's shared one, if any. */
export function suggestedFamilyCalendar(calendars: ConnectedCalendar[]) {
  return calendars.find((calendar) => !calendar.primary && familyName.test(calendar.summary));
}

/** Plain-language line under a calendar's name. */
export function calendarOwnership(calendar: ConnectedCalendar) {
  if (calendar.primary) return "Your personal calendar";
  if (calendar.accessRole === "owner") return "Your calendar";
  if (calendar.accessRole === "writer") return "Shared with you";
  return "View only";
}

export interface CalendarRow extends ConnectedCalendar {
  profileIds: string[];
  ownedConnection: boolean;
  isFamily: boolean;
}

/** Every calendar Homebase shows, family calendar first. */
export function shownCalendars(connection: GoogleCalendarStatus | null | undefined): CalendarRow[] {
  if (!connection?.connected) return [];
  const familyId = connection.defaultCalendarId;
  const rows: CalendarRow[] = (connection.sources ?? []).map((source) => ({ ...source, isFamily: source.id === familyId }));
  if (familyId && !rows.some((row) => row.isFamily)) {
    const calendar = connection.calendars.find((candidate) => candidate.id === familyId);
    rows.push({
      id: familyId,
      summary: calendar?.summary ?? "Family calendar",
      accessRole: calendar?.accessRole ?? "writer",
      backgroundColor: calendar?.backgroundColor,
      primary: calendar?.primary ?? false,
      profileIds: [],
      ownedConnection: Boolean(calendar),
      isFamily: true,
    });
  }
  return rows.sort((a, b) => Number(b.isFamily) - Number(a.isFamily));
}

/** Calendars from the adult's own Google account that Homebase doesn't show yet. */
export function addableCalendars(connection: GoogleCalendarStatus | null | undefined) {
  const shown = new Set(shownCalendars(connection).map((row) => row.id));
  return connection?.calendars.filter((calendar) => calendar.accessRole !== "freeBusyReader" && !shown.has(calendar.id)) ?? [];
}

export interface SourceChange {
  calendarId: string;
  selected: boolean;
  profileIds?: string[];
}

/** Saves which calendars are shown and whose they are, then reloads the status once. */
export function useSaveCalendarSources() {
  const { household } = useHousehold();
  const { refresh } = useGoogleCalendar();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = useCallback(async (changes: SourceChange[]) => {
    if (!household || !changes.length) return true;
    setSaving(true);
    setError(null);
    try {
      for (const change of changes) {
        await invokeCalendar("setSource", {
          householdId: household.id,
          calendarId: change.calendarId,
          selected: change.selected,
          profileIds: change.profileIds ?? [],
        });
      }
      await refresh();
      return true;
    } catch (caught) {
      setError(caught instanceof Error && caught.message ? caught.message : "The calendar could not be saved.");
      return false;
    } finally {
      setSaving(false);
    }
  }, [household, refresh]);
  return { save, saving, error, setError };
}
