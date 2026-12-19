import { describe, expect, it } from "vitest";
import type { PlannerEvent } from "../../data/fixtures";
import type { ResponsibilitySubtask, ResponsibilityTask } from "../../integrations/responsibilities";
import { eventForPerson, possessive, taskForPerson, tasksForPerson } from "./personFocus";

const event = (profiles: string[]): PlannerEvent => ({ id: profiles.join("-") || "all", title: "Event", date: "2026-12-08", start: "09:00", end: "10:00", profiles });
const task = (profileIds: string[], subtasks: ResponsibilitySubtask[] = []): ResponsibilityTask => ({
  id: `task-${profileIds.join("-")}`, title: "Task", notes: null, recurrence: "none", dueDate: null, dueTime: null,
  profileIds, completed: false, occurrenceDate: "2026-12-08", scheduledToday: true, timing: "", subtasks,
});
const step = (id: string, effectiveProfileIds: string[], completed = false): ResponsibilitySubtask => ({
  id, title: id, position: 0, assignmentMode: "explicit", profileIds: effectiveProfileIds, effectiveProfileIds, completed, occurrenceDate: "2026-12-08",
});

describe("person focus", () => {
  it("keeps everything for Everyone", () => {
    expect(eventForPerson(event(["max"]), null)).toBe(true);
    const tasks = [task(["max"]), task([])];
    expect(tasksForPerson(tasks, null)).toBe(tasks);
  });

  it("shows a person's own and household-wide events", () => {
    expect(eventForPerson(event(["anna", "martin"]), "anna")).toBe(true);
    expect(eventForPerson(event(["max"]), "anna")).toBe(false);
    expect(eventForPerson(event([]), "anna")).toBe(true);
    expect(eventForPerson(event(["family"]), "anna")).toBe(true);
  });

  it("filters plain tasks by assignment, with unassigned tasks for everyone", () => {
    expect(taskForPerson(task(["max"]), "anna")).toBeNull();
    expect(taskForPerson(task(["anna", "max"]), "anna")).not.toBeNull();
    expect(taskForPerson(task([]), "anna")).not.toBeNull();
  });

  it("keeps only a person's routine steps and recomputes completion", () => {
    const routine = task(["max"], [step("teeth", ["max"], true), step("bins", []), step("dishes", ["anna"])]);
    expect(taskForPerson(routine, "max")?.subtasks.map((s) => s.id)).toEqual(["teeth", "bins"]);
    expect(taskForPerson(routine, "anna")?.subtasks.map((s) => s.id)).toEqual(["bins", "dishes"]);
    const maxOnly = task(["max"], [step("teeth", ["max"], true)]);
    expect(taskForPerson(maxOnly, "anna")).toBeNull();
    const done = taskForPerson(task([], [step("a", ["max"], true), step("b", ["anna"])]), "max");
    expect(done?.completed).toBe(true);
  });

  it("writes possessive titles", () => {
    expect(possessive("Anna")).toBe("Anna’s");
  });
});
