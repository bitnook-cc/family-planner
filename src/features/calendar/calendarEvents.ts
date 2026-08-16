import { useEffect, useState } from "react";
import { profiles } from "../../data/fixtures";
import type { PlannerEvent, ProfileId } from "../../data/fixtures";
import { getGoogleCalendarEvents } from "../../integrations/googleCalendar";
import type { GoogleCalendarEvent } from "../../integrations/googleCalendar";
import { useAuth } from "../auth/AuthContext";
import { useGoogleCalendar } from "./GoogleCalendarContext";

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

function eventProfiles(event: GoogleCalendarEvent): ProfileId[] {
  const encoded = event.extendedProperties?.shared?.familyPlannerProfileIds;
  if (!encoded) return ["family"];

  try {
    const values = JSON.parse(encoded) as unknown;
    if (!Array.isArray(values)) return ["family"];
    const ids = values.filter(
      (value): value is ProfileId => typeof value === "string" && value in profiles,
    );
    return ids.length ? ids : ["family"];
  } catch {
    return ["family"];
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

export function mapGoogleEvent(event: GoogleCalendarEvent, timeZone: string): PlannerEvent[] {
  const title = event.summary?.trim() || "Untitled event";
  const common = {
    title,
    location: event.location,
    profiles: eventProfiles(event),
    htmlLink: event.htmlLink,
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

export type CalendarEventsState = "idle" | "loading" | "ready" | "error";

export function useGoogleCalendarEvents(timeMin: Date, timeMax: Date) {
  const { status } = useAuth();
  const { connection } = useGoogleCalendar();
  const [events, setEvents] = useState<PlannerEvent[]>([]);
  const [state, setState] = useState<CalendarEventsState>("idle");
  const [error, setError] = useState<string | null>(null);
  const min = timeMin.toISOString();
  const max = timeMax.toISOString();

  useEffect(() => {
    if (status !== "signedIn" || !connection?.defaultCalendarId) {
      return;
    }

    let active = true;
    void Promise.resolve()
      .then(() => {
        if (active) {
          setState("loading");
          setError(null);
        }
        return getGoogleCalendarEvents(min, max);
      })
      .then((result) => {
        if (!active) return;
        setEvents(result.events.flatMap((event) => mapGoogleEvent(event, result.timeZone)));
        setState("ready");
      })
      .catch(() => {
        if (!active) return;
        setEvents([]);
        setError("Google Calendar events could not be loaded.");
        setState("error");
      });

    return () => {
      active = false;
    };
  }, [connection?.defaultCalendarId, max, min, status]);

  return { events, state, error };
}
