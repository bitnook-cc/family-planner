import { describe, expect, it } from "vitest";
import { mergeHouseholdAttendees, nearestGoogleEventColour } from "./googleColours";
import {
  calendarSettingsUrl,
  mirrorEventId,
  mirrorHash,
  mirroredTaskEvent,
  recurrenceRule,
} from "./taskMirror";
import type { MirrorContext, MirrorTask } from "./taskMirror";

const context: MirrorContext = {
  timeZone: "Australia/Sydney",
  today: "2026-12-08",
  appUrl: "https://homebase.example.com",
  assignees: [{ name: "Ava", colour: "#2563eb" }, { name: "Ben", colour: "#16a34a" }],
  completions: [],
  colourByPerson: false,
};
const task = (overrides: Partial<MirrorTask> = {}): MirrorTask => ({
  id: "0f8fad5b-d9cb-469f-a165-70867728950e",
  title: "Bins out",
  notes: null,
  due_date: "2026-12-09", // Wednesday
  due_time: null,
  recurrence: "none",
  created_at: "2026-12-01T00:00:00Z",
  ...overrides,
});

describe("task mirror events", () => {
  it("maps a dated task to an all-day event without reminders", () => {
    const event = mirroredTaskEvent(task(), context)!;
    expect(event.id).toBe("hb0f8fad5bd9cb469fa16570867728950e");
    expect(event.start).toEqual({ date: "2026-12-09" });
    expect(event.end).toEqual({ date: "2026-12-10" });
    expect(event.recurrence).toEqual([]);
    expect(event.reminders.overrides).toEqual([]);
    expect(event.description).toContain("Assigned: Ava, Ben");
    expect(event.description).toContain("https://homebase.example.com/tasks");
    expect(event.extendedProperties.private.homebaseTaskId).toBe(task().id);
  });

  it("maps a timed task to a 15 minute event with a 10 minute popup", () => {
    const event = mirroredTaskEvent(task({ due_time: "23:50:00", notes: "Green lid" }), context)!;
    expect(event.start).toEqual({ dateTime: "2026-12-09T23:50:00", timeZone: "Australia/Sydney" });
    expect(event.end).toEqual({ dateTime: "2026-12-10T00:05:00", timeZone: "Australia/Sydney" });
    expect(event.reminders.overrides).toEqual([{ method: "popup", minutes: 10 }]);
    expect(event.description.startsWith("Green lid\n")).toBe(true);
  });

  it("alerts at the due time when the task has an alert", () => {
    expect(mirroredTaskEvent(task({ due_time: "07:30", alert: true }), context)!.reminders.overrides)
      .toEqual([{ method: "popup", minutes: 0 }]);
  });

  it("skips undated, completed one-off tasks and subtasks", () => {
    expect(mirroredTaskEvent(task({ due_date: null }), context)).toBeNull();
    expect(mirroredTaskEvent(task(), { ...context, completions: [{ occurrence_date: "2026-12-09" }] })).toBeNull();
    expect(mirroredTaskEvent(task({ parent_task_id: "x" }), context)).toBeNull();
  });

  it("keeps recurring series after a completion and starts undated series on creation day", () => {
    const event = mirroredTaskEvent(task({ recurrence: "daily", due_date: null }), {
      ...context, completions: [{ occurrence_date: "2026-12-08" }],
    })!;
    expect(event.start).toEqual({ date: "2026-12-01" });
    expect(event.recurrence).toEqual(["RRULE:FREQ=DAILY"]);
  });

  it("lists rotation and colours by the first person when enabled", () => {
    const event = mirroredTaskEvent(task({ rotate_assignees: true }), { ...context, colourByPerson: true })!;
    expect(event.description).toContain("Takes turns: Ava, Ben");
    expect(event.colorId).toBe("9");
  });

  it("moves after-completion tasks to the next due date", () => {
    const event = mirroredTaskEvent(task({ recurrence: "after_completion", recurrence_interval_days: 3 }), {
      ...context,
      completions: [{ occurrence_date: "2026-12-09", completed_at: "2026-12-10T22:00:00Z" }],
    })!;
    // 22:00 UTC on the 10th is the 11th in Sydney.
    expect(event.start).toEqual({ date: "2026-12-14" });
    expect(event.recurrence).toEqual([]);
  });
});

describe("recurrence rules", () => {
  it("builds rules for each recurrence", () => {
    expect(recurrenceRule(task({ recurrence: "weekdays" }), "2026-12-09")).toBe("RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR");
    expect(recurrenceRule(task({ recurrence: "weekly" }), "2026-12-09")).toBe("RRULE:FREQ=WEEKLY;BYDAY=WE");
    expect(recurrenceRule(task({ recurrence: "fortnightly", recurrence_weekdays: [5, 1] }), "2026-12-09"))
      .toBe("RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,FR");
    expect(recurrenceRule(task({ recurrence: "monthly", recurrence_monthly: "date" }), "2026-12-09"))
      .toBe("RRULE:FREQ=MONTHLY;BYMONTHDAY=9");
    expect(recurrenceRule(task({ recurrence: "monthly", recurrence_monthly: "date" }), "2026-12-31"))
      .toBe("RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1");
    expect(recurrenceRule(task({ recurrence: "monthly", recurrence_monthly: "date" }), "2027-01-29"))
      .toBe("RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29;BYSETPOS=-1");
    expect(recurrenceRule(task({ recurrence: "monthly", recurrence_monthly: "weekday" }), "2026-12-09"))
      .toBe("RRULE:FREQ=MONTHLY;BYDAY=2WE");
    expect(recurrenceRule(task({ recurrence: "monthly", recurrence_monthly: "weekday" }), "2026-12-30"))
      .toBe("RRULE:FREQ=MONTHLY;BYDAY=-1WE");
    expect(recurrenceRule(task({ recurrence: "after_completion" }), "2026-12-09")).toBeNull();
  });

  it("starts weekly series on the first selected weekday", () => {
    const event = mirroredTaskEvent(task({ recurrence: "weekly", recurrence_weekdays: [1] }), context)!;
    expect(event.start).toEqual({ date: "2026-12-14" });
    const weekdays = mirroredTaskEvent(task({ recurrence: "weekdays", due_date: "2026-12-12" }), context)!;
    expect(weekdays.start).toEqual({ date: "2026-12-14" });
  });
});

describe("mirror helpers", () => {
  it("hashes deterministically per calendar", async () => {
    const event = mirroredTaskEvent(task(), context)!;
    expect(await mirrorHash("a", event)).toBe(await mirrorHash("a", { ...event }));
    expect(await mirrorHash("a", event)).not.toBe(await mirrorHash("b", event));
  });

  it("uses a valid base32hex event id and a settings link", () => {
    expect(mirrorEventId("ABC-def")).toBe("hbabcdef");
    expect(calendarSettingsUrl("abc@group.calendar.google.com"))
      .toBe("https://calendar.google.com/calendar/u/0/r/settings/calendar/YWJjQGdyb3VwLmNhbGVuZGFyLmdvb2dsZS5jb20");
  });

  it("matches profile colours to the nearest Google event colour", () => {
    expect(nearestGoogleEventColour("#d50000")).toBe("11");
    expect(["2", "10"]).toContain(nearestGoogleEventColour("#16a34a"));
    expect(nearestGoogleEventColour("#f59e0b")).toBe("5");
    expect(nearestGoogleEventColour("nope")).toBeNull();
  });

  it("invites assigned household adults and keeps outside guests", () => {
    expect(mergeHouseholdAttendees(
      [{ email: "coach@example.com" }, { email: "ben@example.com", responseStatus: "accepted" }],
      ["ava@example.com", "ben@example.com", "owner@example.com"],
      ["Ava@example.com", "owner@example.com"],
      "owner@example.com",
    )).toEqual([{ email: "coach@example.com" }, { email: "ava@example.com" }]);
  });
});
