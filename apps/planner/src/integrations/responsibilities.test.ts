import type { User } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTask, updateTask } from "./responsibilities";

const integrationMocks = vi.hoisted(() => ({
  dispatchPushNotifications: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("./supabase/client", () => ({
  supabase: { rpc: integrationMocks.rpc },
}));

vi.mock("./pushNotifications", () => ({
  dispatchPushNotifications: integrationMocks.dispatchPushNotifications,
}));

const input = {
  title: "  Put the bins out  ",
  notes: "  Before dinner  ",
  dueDate: "2026-08-29",
  dueTime: "18:00",
  recurrence: "weekly" as const,
  recurrenceWeekdays: [1, 3, 5],
  recurrenceMonthly: "weekday" as const,
  recurrenceIntervalDays: 4,
  alert: true,
  rotateAssignees: true,
  profileIds: ["profile-1", "profile-2"],
  subtasks: [
    {
      title: "Put bin by the kerb",
      assignmentMode: "inherit" as const,
      profileIds: [],
    },
  ],
};

describe("task writes", () => {
  beforeEach(() => {
    integrationMocks.rpc.mockReset().mockResolvedValue({ data: "task-1", error: null });
    integrationMocks.dispatchPushNotifications.mockReset().mockResolvedValue(undefined);
  });

  it("creates the task and assignments in one RPC before dispatching push", async () => {
    await createTask("household-1", { id: "user-1" } as User, input);

    expect(integrationMocks.rpc).toHaveBeenCalledWith("create_task_command", {
      operation_id: expect.any(String),
      target_household_id: "household-1",
      task_title: "Put the bins out",
      task_notes: "Before dinner",
      task_due_date: "2026-08-29",
      task_due_time: "18:00",
      task_recurrence: "weekly",
      task_recurrence_weekdays: [1, 3, 5],
      task_recurrence_monthly: "date",
      task_recurrence_interval_days: null,
      task_alert: true,
      task_rotate_assignees: true,
      assigned_profile_ids: ["profile-1", "profile-2"],
      task_subtasks: [
        {
          title: "Put bin by the kerb",
          position: 0,
          assignmentMode: "inherit",
          profileIds: [],
        },
      ],
    });
    expect(integrationMocks.dispatchPushNotifications).toHaveBeenCalledWith("household-1");
  });

  it("updates the task and replacement assignments in one RPC", async () => {
    await updateTask("household-1", "task-1", input);

    expect(integrationMocks.rpc).toHaveBeenCalledWith("update_task_with_assignments", {
      target_household_id: "household-1",
      target_task_id: "task-1",
      task_title: "Put the bins out",
      task_notes: "Before dinner",
      task_due_date: "2026-08-29",
      task_due_time: "18:00",
      task_recurrence: "weekly",
      task_recurrence_weekdays: [1, 3, 5],
      task_recurrence_monthly: "date",
      task_recurrence_interval_days: null,
      task_alert: true,
      task_rotate_assignees: true,
      assigned_profile_ids: ["profile-1", "profile-2"],
      task_subtasks: [
        {
          title: "Put bin by the kerb",
          position: 0,
          assignmentMode: "inherit",
          profileIds: [],
        },
      ],
    });
  });
});
