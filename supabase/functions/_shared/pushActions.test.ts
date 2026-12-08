import { describe, expect, it } from "vitest";
import {
  buildPushPayload,
  createPushActionToken,
  hashPushActionToken,
  notificationTag,
  parsePushActionRequest,
  planPushActions,
  pushActionStatus,
} from "./pushActions";

const context = {
  task_id: "task-1",
  occurrence_date: "2026-12-08",
  task_due_date: "2026-12-08",
  local_today: "2026-12-08",
};

const record = {
  kind: "task_due" as const,
  title: "Task due",
  body: "Bins out",
  target_url: "/tasks?task=task-1",
  dedupe_key: "leaf:task-1:due:2026-12-08:user-1",
};

describe("push action planning", () => {
  it("offers Done and Snooze on due-task notifications", () => {
    expect(planPushActions("task_due", context)).toEqual({
      actions: ["done", "snooze"],
      occurrenceDate: "2026-12-08",
    });
    expect(planPushActions("household_task_due", context)?.actions).toEqual(["done", "snooze"]);
    expect(planPushActions("task_due", { ...context, occurrence_date: null })).toBeNull();
  });

  it("offers Done on assignments only when the task is due today", () => {
    expect(planPushActions("task_assigned", { ...context, occurrence_date: null })).toEqual({
      actions: ["done"],
      occurrenceDate: "2026-12-08",
    });
    expect(planPushActions("task_assigned", { ...context, task_due_date: "2026-12-09" })).toBeNull();
    expect(planPushActions("task_assigned", { ...context, task_due_date: null })).toBeNull();
  });

  it("offers nothing without an actionable task", () => {
    expect(planPushActions("task_due", null)).toBeNull();
    expect(planPushActions("leave_time", context)).toBeNull();
  });
});

describe("push payloads", () => {
  it("keeps plain notifications unchanged", () => {
    expect(buildPushPayload(record)).toEqual({
      title: "Task due",
      body: "Bins out",
      url: "/tasks?task=task-1",
      tag: "leaf:task-1:due:2026-12-08:user-1",
    });
  });

  it("adds labelled actions with the token and the alert flag", () => {
    const payload = buildPushPayload({ ...record, alert: true }, ["done", "snooze"], "token");
    expect(payload.actions).toEqual([
      { action: "done", title: "Done" },
      { action: "snooze", title: "Snooze 10 min" },
    ]);
    expect(payload.actionToken).toBe("token");
    expect(payload.alert).toBe(true);
  });

  it("omits actions without a token", () => {
    expect(buildPushPayload(record, ["done"]).actions).toBeUndefined();
  });

  it("gives snoozed copies the original tag", () => {
    expect(notificationTag(`${record.dedupe_key}:snooze:1765180800000`)).toBe(record.dedupe_key);
    expect(buildPushPayload({ ...record, dedupe_key: `${record.dedupe_key}:snooze:1` }).tag)
      .toBe(record.dedupe_key);
  });
});

describe("push action tokens", () => {
  it("creates unique URL-safe tokens with hex SHA-256 hashes", async () => {
    const token = createPushActionToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(createPushActionToken()).not.toBe(token);
    expect(await hashPushActionToken("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    expect(await hashPushActionToken(token)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("validates action requests", () => {
    const token = createPushActionToken();
    expect(parsePushActionRequest({ token, action: "done" })).toEqual({ token, action: "done" });
    expect(parsePushActionRequest({ token, action: "snooze" })?.action).toBe("snooze");
    expect(parsePushActionRequest({ token, action: "delete" })).toBeNull();
    expect(parsePushActionRequest({ token: "short", action: "done" })).toBeNull();
    expect(parsePushActionRequest(null)).toBeNull();
  });

  it("maps database results to HTTP statuses", () => {
    expect(pushActionStatus("done")).toBe(200);
    expect(pushActionStatus("snoozed")).toBe(200);
    expect(pushActionStatus("already_done")).toBe(200);
    expect(pushActionStatus("used")).toBe(409);
    expect(pushActionStatus("expired")).toBe(410);
    expect(pushActionStatus("invalid")).toBe(404);
    expect(pushActionStatus(null)).toBe(404);
  });
});
