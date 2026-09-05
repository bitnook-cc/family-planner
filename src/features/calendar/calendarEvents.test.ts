import { describe, expect, it } from "vitest";
import { mapGoogleEvent } from "./calendarEvents";

describe("Google Calendar event mapping", () => {
  it("keeps source identities and Google version metadata distinct", () => {
    const event = { id: "same-id", etag: '"version-2"', recurringEventId: "series", start: { dateTime: "2026-09-01T09:00:00+10:00" }, end: { dateTime: "2026-09-01T10:00:00+10:00" } };
    const [first] = mapGoogleEvent({ ...event, calendarId: "family" }, "Australia/Sydney");
    const [second] = mapGoogleEvent({ ...event, calendarId: "school" }, "Australia/Sydney");
    expect(first.id).not.toBe(second.id);
    expect(first.sourceId).toBe("same-id");
    expect(first.sourceEvent).toMatchObject({ etag: '"version-2"', recurringEventId: "series", calendarId: "family" });
  });

  it("uses profile mappings only when no explicit Homebase assignment exists", () => {
    const event = { id: "mapped", start: { date: "2026-09-01" }, end: { date: "2026-09-02" }, mappedProfileIds: ["anna", "deleted-profile"] };
    const valid = new Set(["anna"]);
    expect(mapGoogleEvent(event, "Australia/Sydney", valid)[0].profiles).toEqual(["anna"]);
    expect(mapGoogleEvent({ ...event, extendedProperties: { shared: { familyPlannerProfileIds: "[]" } } }, "Australia/Sydney", valid)[0].profiles).toEqual([]);
  });

  it("maps a timed event and its shared household profile assignments", () => {
    const events = mapGoogleEvent(
      {
        id: "google-1",
        summary: "School pickup",
        location: "School gate",
        start: { dateTime: "2026-08-17T15:00:00+10:00" },
        end: { dateTime: "2026-08-17T15:30:00+10:00" },
        extendedProperties: {
          shared: { familyPlannerProfileIds: JSON.stringify(["anna", "max"]) },
        },
      },
      "Australia/Sydney",
    );

    expect(events).toEqual([
      expect.objectContaining({
        id: "google-1",
        title: "School pickup",
        date: "2026-08-17",
        start: "3:00 pm",
        end: "3:30 pm",
        profiles: ["anna", "max"],
        allDay: false,
      }),
    ]);
  });

  it("expands a multi-day all-day event using Google's exclusive end date", () => {
    const events = mapGoogleEvent(
      {
        id: "google-2",
        summary: "School holidays",
        start: { date: "2026-09-01" },
        end: { date: "2026-09-03" },
      },
      "Australia/Sydney",
    );

    expect(events.map((event) => event.date)).toEqual(["2026-09-01", "2026-09-02"]);
    expect(events.every((event) => event.allDay)).toBe(true);
    expect(events.map((event) => `${event.multiDayIndex}/${event.multiDayTotal}`))
      .toEqual(["1/2", "2/2"]);
  });

  it("segments a timed multi-day event in the household timezone", () => {
    const events = mapGoogleEvent(
      {
        id: "google-3",
        summary: "Family road trip",
        start: { dateTime: "2026-09-01T15:00:00+10:00" },
        end: { dateTime: "2026-09-03T10:30:00+10:00" },
      },
      "Australia/Sydney",
    );

    expect(events.map((event) => ({
      date: event.date,
      start: event.start,
      end: event.end,
      progress: `${event.multiDayIndex}/${event.multiDayTotal}`,
    }))).toEqual([
      { date: "2026-09-01", start: "3:00 pm", end: "12:00 am", progress: "1/3" },
      { date: "2026-09-02", start: "12:00 am", end: "12:00 am", progress: "2/3" },
      { date: "2026-09-03", start: "12:00 am", end: "10:30 am", progress: "3/3" },
    ]);
  });

  it("does not add an empty segment when a timed event ends at midnight", () => {
    const events = mapGoogleEvent(
      {
        id: "google-4",
        summary: "Overnight care",
        start: { dateTime: "2026-09-01T20:00:00+10:00" },
        end: { dateTime: "2026-09-02T00:00:00+10:00" },
      },
      "Australia/Sydney",
    );

    expect(events).toHaveLength(1);
    expect(events[0]).toEqual(expect.objectContaining({
      id: "google-4",
      date: "2026-09-01",
    }));
    expect(events[0].multiDayIndex).toBeUndefined();
    expect(events[0].multiDayTotal).toBeUndefined();
  });
});
