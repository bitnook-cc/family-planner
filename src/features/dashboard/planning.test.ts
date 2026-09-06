import { describe, expect, it } from "vitest";
import { dayEmphasis, scheduledTomorrow, taskMatches, taskOverdue } from "./planning";
import type { ResponsibilityTask } from "../../integrations/responsibilities";
const task: ResponsibilityTask = { id: "task", title: "School bag", notes: null, recurrence: "none", dueDate: "2026-09-07", dueTime: "08:00", profileIds: [], completed: false, occurrenceDate: "2026-09-07", scheduledToday: true, timing: "", subtasks: [] };
describe("adaptive household planning", () => {
  it("changes emphasis only at stable day boundaries", () => {
    expect(dayEmphasis(11).phase).toBe("morning"); expect(dayEmphasis(12).phase).toBe("daytime"); expect(dayEmphasis(17).phase).toBe("evening");
  });
  it("distinguishes overdue and complete work", () => {
    expect(taskOverdue(task, "2026-09-07", "09:00")).toBe(true);
    expect(taskOverdue({ ...task, completed: true }, "2026-09-07", "09:00")).toBe(false);
    expect(taskMatches(task, "completed", "all", "", "2026-09-07", "09:00")).toBe(false);
  });
  it("matches inherited and explicit subtasks rather than just their root", () => {
    const routine = { ...task, subtasks: [{ id: "child", title: "Pack boots", position: 0, assignmentMode: "explicit" as const, profileIds: ["sam"], effectiveProfileIds: ["sam"], completed: false, occurrenceDate: task.occurrenceDate }] };
    expect(taskMatches(routine, "open", "sam", "boots", "2026-09-07", "09:00")).toBe(true);
    expect(taskMatches(routine, "open", "household", "", "2026-09-07", "09:00")).toBe(false);
  });
  it("previews fresh recurring tasks even when today is complete", () => {
    expect(scheduledTomorrow({ ...task, recurrence: "daily", completed: true }, "2026-09-08")).toBe(true);
    expect(scheduledTomorrow({ ...task, recurrence: "weekdays" }, "2026-09-12")).toBe(false);
  });
  it("includes a weekly routine later in the upcoming week", () => {
    expect(taskMatches({ ...task, recurrence: "weekly", completed: true }, "upcoming", "all", "", "2026-09-07", "09:00")).toBe(true);
  });
  it("preserves the original weekday when a weekly task has no due date", () => {
    const weekly = { ...task, recurrence: "weekly" as const, dueDate: null, scheduleStartsOn: "2026-09-01" };
    expect(scheduledTomorrow(weekly, "2026-09-08")).toBe(true);
    expect(scheduledTomorrow(weekly, "2026-09-14")).toBe(false);
  });
});
