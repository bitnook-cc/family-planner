import { describe, expect, it } from "vitest";
import type { HouseholdReminder } from "../../integrations/reminders";
import { reminderIsDue, zonedDateTime } from "./reminderSchedule";

function reminder(overrides: Partial<HouseholdReminder> = {}): HouseholdReminder {
  return {
    id: "reminder-1",
    title: "Leave for school",
    notes: null,
    startsOn: "2026-08-24",
    reminderTime: "08:00",
    recurrence: "none",
    profileIds: [],
    occurrenceDate: "2026-08-24",
    scheduledToday: true,
    acknowledged: false,
    acknowledgedAt: null,
    ...overrides,
  };
}

describe("reminder scheduling", () => {
  it("uses the household timezone", () => {
    expect(zonedDateTime(new Date("2026-08-23T22:30:00Z"), "Australia/Sydney")).toEqual({
      date: "2026-08-24",
      time: "08:30",
    });
  });

  it("activates a one-off reminder at its local time", () => {
    const now = new Date("2026-08-23T22:30:00Z");
    expect(reminderIsDue(reminder(), now, "Australia/Sydney")).toBe(true);
    expect(reminderIsDue(reminder({ reminderTime: "09:00" }), now, "Australia/Sydney")).toBe(false);
  });

  it("keeps an overdue one-off reminder active until acknowledged", () => {
    const now = new Date("2026-08-24T22:30:00Z");
    expect(reminderIsDue(reminder(), now, "Australia/Sydney")).toBe(true);
    expect(reminderIsDue(reminder({ acknowledged: true }), now, "Australia/Sydney")).toBe(false);
  });

  it("only activates recurring reminders on scheduled days", () => {
    const monday = new Date("2026-08-23T22:30:00Z");
    const sunday = new Date("2026-08-22T22:30:00Z");
    const weekday = reminder({ recurrence: "weekdays", startsOn: "2026-08-01" });
    expect(reminderIsDue(weekday, monday, "Australia/Sydney")).toBe(true);
    expect(reminderIsDue(weekday, sunday, "Australia/Sydney")).toBe(false);
  });
});
