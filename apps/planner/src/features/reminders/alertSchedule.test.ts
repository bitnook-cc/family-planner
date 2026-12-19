import { describe, expect, it } from "vitest";
import type { ResponsibilityTask } from "../../integrations/responsibilities";
import { taskAlertIsDue, zonedDateTime } from "./alertSchedule";

function task(overrides: Partial<ResponsibilityTask> = {}): ResponsibilityTask {
  return {
    id: "task-1",
    title: "Leave for school",
    notes: null,
    dueDate: "2026-08-24",
    dueTime: "08:00",
    recurrence: "none",
    alert: true,
    profileIds: [],
    completed: false,
    occurrenceDate: "2026-08-24",
    scheduledToday: true,
    timing: "",
    subtasks: [],
    ...overrides,
  };
}

describe("task alerts", () => {
  it("uses the household timezone", () => {
    expect(zonedDateTime(new Date("2026-08-23T22:30:00Z"), "Australia/Sydney")).toEqual({
      date: "2026-08-24",
      time: "08:30",
    });
  });

  it("activates an alerted one-off task at its local time", () => {
    const now = new Date("2026-08-23T22:30:00Z");
    expect(taskAlertIsDue(task(), now, "Australia/Sydney")).toBe(true);
    expect(taskAlertIsDue(task({ dueTime: "09:00" }), now, "Australia/Sydney")).toBe(false);
    expect(taskAlertIsDue(task({ alert: false }), now, "Australia/Sydney")).toBe(false);
  });

  it("keeps an overdue alert active until the task is done", () => {
    const now = new Date("2026-08-24T22:30:00Z");
    expect(taskAlertIsDue(task(), now, "Australia/Sydney")).toBe(true);
    expect(taskAlertIsDue(task({ completed: true }), now, "Australia/Sydney")).toBe(false);
  });

  it("only alerts repeating tasks on scheduled days", () => {
    const monday = new Date("2026-08-23T22:30:00Z");
    const sunday = new Date("2026-08-22T22:30:00Z");
    const weekday = task({ recurrence: "weekdays", dueDate: "2026-08-01", scheduleStartsOn: "2026-08-01" });
    expect(taskAlertIsDue({ ...weekday, occurrenceDate: "2026-08-24" }, monday, "Australia/Sydney")).toBe(true);
    expect(taskAlertIsDue({ ...weekday, occurrenceDate: "2026-08-23" }, sunday, "Australia/Sydney")).toBe(false);
    const mwf = task({ recurrence: "weekly", recurrenceWeekdays: [1, 3, 5], dueDate: "2026-08-01", occurrenceDate: "2026-08-24" });
    expect(taskAlertIsDue(mwf, monday, "Australia/Sydney")).toBe(true);
  });
});
