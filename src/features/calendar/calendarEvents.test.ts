import { describe, expect, it } from "vitest";
import { mapGoogleEvent } from "./calendarEvents";

describe("Google Calendar event mapping", () => {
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
  });
});
