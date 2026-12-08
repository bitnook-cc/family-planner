import { describe, expect, it, vi } from "vitest";
import {
  actionFailureNotification,
  alertVibratePattern,
  isNotificationAction,
  notificationFromPayload,
  notificationUrl,
  pushActionEndpoint,
  sendNotificationAction,
} from "./notificationActions";

const origin = "https://homebase.example";

describe("notificationFromPayload", () => {
  it("keeps plain notifications without actions", () => {
    const { title, options } = notificationFromPayload({
      title: "New task assignment",
      body: "Bins out",
      url: "/tasks?task=1",
      tag: "task:1",
    }, origin);
    expect(title).toBe("New task assignment");
    expect(options.tag).toBe("task:1");
    expect(options.actions).toBeUndefined();
    expect(options.requireInteraction).toBeUndefined();
    expect(options.data).toEqual({ url: "/tasks?task=1" });
  });

  it("adds known actions and keeps the token in notification data", () => {
    const { options } = notificationFromPayload({
      title: "Task due",
      tag: "leaf:1",
      actionToken: "token-1",
      actions: [
        { action: "done", title: "Done" },
        { action: "snooze", title: "Snooze 10 min" },
        { action: "delete", title: "Delete" },
      ],
    }, origin);
    expect(options.actions).toEqual([
      { action: "done", title: "Done" },
      { action: "snooze", title: "Snooze 10 min" },
    ]);
    expect(options.data.actionToken).toBe("token-1");
  });

  it("drops actions without a token", () => {
    const { options } = notificationFromPayload({ actions: [{ action: "done", title: "Done" }] }, origin);
    expect(options.actions).toBeUndefined();
    expect(options.data.actionToken).toBeUndefined();
  });

  it("makes alerted tasks persistent with a distinct tag and vibration", () => {
    const { options } = notificationFromPayload({ tag: "leaf:1", alert: true }, origin);
    expect(options.requireInteraction).toBe(true);
    expect(options.tag).toBe("alert:leaf:1");
    expect(options.renotify).toBe(true);
    expect(options.vibrate).toEqual(alertVibratePattern);
  });

  it("falls back to /tasks for foreign or missing URLs", () => {
    expect(notificationUrl("https://evil.example/x", origin)).toBe("/tasks");
    expect(notificationUrl(undefined, origin)).toBe("/tasks");
    expect(notificationFromPayload({}, origin).title).toBe("Homebase");
  });
});

describe("notification actions", () => {
  it("recognises only Done and Snooze", () => {
    expect(isNotificationAction("done")).toBe(true);
    expect(isNotificationAction("snooze")).toBe(true);
    expect(isNotificationAction("")).toBe(false);
  });

  it("builds the push-action endpoint from the Supabase URL", () => {
    expect(pushActionEndpoint("https://ref.supabase.co/")).toBe("https://ref.supabase.co/functions/v1/push-action");
    expect(pushActionEndpoint(undefined)).toBeNull();
  });

  it("posts the token and action", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    await expect(sendNotificationAction({
      endpoint: "https://ref.supabase.co/functions/v1/push-action",
      apiKey: "sb_publishable_x",
      token: "token-1",
      action: "snooze",
      fetcher,
    })).resolves.toBe(true);
    expect(fetcher).toHaveBeenCalledWith("https://ref.supabase.co/functions/v1/push-action", {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: "sb_publishable_x" },
      body: JSON.stringify({ token: "token-1", action: "snooze" }),
    });
  });

  it("reports failures from the server, the network, or missing configuration", async () => {
    const rejected = vi.fn().mockResolvedValue(new Response("{}", { status: 410 }));
    const offline = vi.fn().mockRejectedValue(new TypeError("offline"));
    const base = { token: "t", action: "done" as const };
    await expect(sendNotificationAction({ ...base, endpoint: "https://x/y", fetcher: rejected })).resolves.toBe(false);
    await expect(sendNotificationAction({ ...base, endpoint: "https://x/y", fetcher: offline })).resolves.toBe(false);
    await expect(sendNotificationAction({ ...base, endpoint: null })).resolves.toBe(false);
  });

  it("builds a fallback notification that opens the task", () => {
    const failure = actionFailureNotification({ url: "/tasks?task=1", actionToken: "t" }, "leaf:1");
    expect(failure.title).toBe("Couldn’t update — open Homebase");
    expect(failure.options.data).toEqual({ url: "/tasks?task=1" });
    expect(failure.options.tag).toBe("leaf:1:action-failed");
  });
});
