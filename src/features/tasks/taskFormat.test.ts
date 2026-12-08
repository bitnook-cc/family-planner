import { describe, expect, it } from "vitest";
import type { ResponsibilityTask } from "../../integrations/responsibilities";
import { describeTaskTiming, friendlyDate, taskBucket } from "./taskFormat";

const base: ResponsibilityTask = {
  id: "task", title: "Bins", notes: null, recurrence: "none", dueDate: null, dueTime: null,
  profileIds: [], completed: false, occurrenceDate: "2026-12-08", scheduledToday: true, timing: "", subtasks: [],
};

describe("task timing presentation", () => {
  it("uses relative day names instead of ISO dates", () => {
    expect(friendlyDate("2026-12-08", "2026-12-08")).toBe("Today");
    expect(friendlyDate("2026-12-09", "2026-12-08")).toBe("Tomorrow");
    expect(friendlyDate("2026-12-11", "2026-12-08")).toBe("Friday");
    expect(describeTaskTiming({ ...base, dueDate: "2026-12-09", dueTime: "19:00" }, "2026-12-08")).toBe("Tomorrow · 7:00 pm");
    expect(describeTaskTiming({ ...base, recurrence: "weekdays", dueTime: "07:30" }, "2026-12-08")).toBe("Weekdays · 7:30 am");
    expect(describeTaskTiming(base, "2026-12-08")).toBe("No date");
  });

  it("groups tasks into overdue, today, upcoming and any-time buckets", () => {
    expect(taskBucket({ ...base, dueDate: "2026-12-07" }, "2026-12-08", "09:00:00")).toBe("overdue");
    expect(taskBucket({ ...base, dueDate: "2026-12-08", dueTime: "08:00" }, "2026-12-08", "09:00:00")).toBe("overdue");
    expect(taskBucket({ ...base, dueDate: "2026-12-08", dueTime: "18:00" }, "2026-12-08", "09:00:00")).toBe("today");
    expect(taskBucket({ ...base, dueDate: "2026-12-10" }, "2026-12-08", "09:00:00")).toBe("upcoming");
    expect(taskBucket(base, "2026-12-08", "09:00:00")).toBe("someday");
    expect(taskBucket({ ...base, completed: true }, "2026-12-08", "09:00:00")).toBe("done");
  });
});
