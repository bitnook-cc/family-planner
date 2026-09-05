import { useCallback, useEffect, useMemo } from "react";
import type { PlannerEvent, ProfileId } from "../../data/fixtures";
import type { GoogleCalendarEvent } from "../../integrations/googleCalendar";
import { useHousehold } from "../household/HouseholdContext";
import { replicaWindowContains, useCalendarReplica } from "./CalendarReplicaContext";

function zonedDateKey(value: string, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-AU", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(value));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((candidate) => candidate.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function zonedTime(value: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-AU", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })
    .format(new Date(value))
    .toLocaleLowerCase("en-AU");
}

function eventProfiles(event: GoogleCalendarEvent, validProfileIds?: ReadonlySet<string>): ProfileId[] {
  const encoded = event.extendedProperties?.shared?.familyPlannerProfileIds;
  if (!encoded) return (event.mappedProfileIds ?? []).filter((id) => !validProfileIds || validProfileIds.has(id));

  try {
    const values = JSON.parse(encoded) as unknown;
    if (!Array.isArray(values)) return [];
    const ids = values.filter(
      (value): value is ProfileId =>
        typeof value === "string" && (!validProfileIds || validProfileIds.has(value)),
    );
    return ids;
  } catch {
    return [];
  }
}

function dateRange(start: string, exclusiveEnd: string) {
  const dates: string[] = [];
  const cursor = new Date(`${start}T00:00:00Z`);
  const end = new Date(`${exclusiveEnd}T00:00:00Z`);
  while (cursor < end) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

function nextDate(date: string) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + 1);
  return value.toISOString().slice(0, 10);
}

function multiDayPosition(index: number, total: number) {
  return total > 1 ? { multiDayIndex: index + 1, multiDayTotal: total } : {};
}

export function mapGoogleEvent(
  event: GoogleCalendarEvent,
  timeZone: string,
  validProfileIds?: ReadonlySet<string>,
): PlannerEvent[] {
  const title = event.summary?.trim() || "Untitled event";
  const common = {
    sourceEvent: event,
    title,
    location: event.location,
    profiles: eventProfiles(event, validProfileIds),
    htmlLink: event.htmlLink,
    colour: event.localColour,
  };

  if (event.start.date && event.end.date) {
    const dates = dateRange(event.start.date, event.end.date);
    return dates.map((date, index) => ({
      ...common,
      id: `${event.calendarId ? `${event.calendarId}:` : ""}${event.id}:${date}`,
      sourceId: event.id,
      date,
      start: "All day",
      end: "",
      allDay: true,
      ...multiDayPosition(index, dates.length),
    }));
  }

  if (!event.start.dateTime || !event.end.dateTime) return [];
  const startDateTime = event.start.dateTime;
  const endDateTime = event.end.dateTime;
  const startDate = zonedDateKey(startDateTime, timeZone);
  const endDate = zonedDateKey(endDateTime, timeZone);
  const endAtMidnight = zonedTime(endDateTime, timeZone) === "12:00 am";
  const dates = dateRange(startDate, endAtMidnight ? endDate : nextDate(endDate));
  const segments = dates.length ? dates : [startDate];
  return segments.map((date, index) => ({
    ...common,
    id: `${event.calendarId ? `${event.calendarId}:` : ""}${segments.length > 1 ? `${event.id}:${date}` : event.id}`,
    sourceId: event.id,
    date,
    start: index === 0 ? zonedTime(startDateTime, timeZone) : "12:00 am",
    end: index === segments.length - 1
      ? zonedTime(endDateTime, timeZone)
      : "12:00 am",
    startDateTime,
    endDateTime,
    allDay: false,
    ...multiDayPosition(index, segments.length),
  }));
}

export type CalendarEventsState = "idle" | "loading" | "ready" | "offline" | "error";

export function useGoogleCalendarEvents(timeMin: Date, timeMax: Date) {
  const { profiles } = useHousehold();
  const { state, snapshot, error, ensureRange, refresh } = useCalendarReplica();
  const validProfileIds = useMemo(() => new Set(profiles.map((profile) => profile.id)), [profiles]);
  const min = timeMin.toISOString();
  const max = timeMax.toISOString();

  useEffect(() => {
    void ensureRange(min, max);
  }, [ensureRange, max, min]);

  const selectedWindow = useMemo(() => {
    if (!snapshot) return null;
    return [...snapshot.windows]
      .filter((window) => replicaWindowContains(window, min, max))
      .sort((left, right) => right.syncedAt.localeCompare(left.syncedAt))[0] ?? null;
  }, [max, min, snapshot]);

  const events = useMemo(() => {
    if (!selectedWindow) return [];
    const minDate = zonedDateKey(min, selectedWindow.timeZone);
    const maxDate = zonedDateKey(max, selectedWindow.timeZone);
    return selectedWindow.events
      .flatMap((event) => mapGoogleEvent(event, selectedWindow.timeZone, validProfileIds))
      .filter((event) => event.date >= minDate && event.date < maxDate);
  }, [max, min, selectedWindow, validProfileIds]);

  const visibleState: CalendarEventsState = selectedWindow && state === "loading" ? "ready" : state;
  const requestRefresh = useCallback(() => {
    void refresh();
  }, [refresh]);
  return { events, state: visibleState, error, refresh: requestRefresh };
}
