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
  if (!encoded) return [];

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

export function mapGoogleEvent(
  event: GoogleCalendarEvent,
  timeZone: string,
  validProfileIds?: ReadonlySet<string>,
): PlannerEvent[] {
  const title = event.summary?.trim() || "Untitled event";
  const common = {
    title,
    location: event.location,
    profiles: eventProfiles(event, validProfileIds),
    htmlLink: event.htmlLink,
    colour: event.localColour,
  };

  if (event.start.date && event.end.date) {
    return dateRange(event.start.date, event.end.date).map((date) => ({
      ...common,
      id: `${event.id}:${date}`,
      sourceId: event.id,
      date,
      start: "All day",
      end: "",
      allDay: true,
    }));
  }

  if (!event.start.dateTime || !event.end.dateTime) return [];
  return [
    {
      ...common,
      id: event.id,
      sourceId: event.id,
      date: zonedDateKey(event.start.dateTime, timeZone),
      start: zonedTime(event.start.dateTime, timeZone),
      end: zonedTime(event.end.dateTime, timeZone),
      startDateTime: event.start.dateTime,
      endDateTime: event.end.dateTime,
      allDay: false,
    },
  ];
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
