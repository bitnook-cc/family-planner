import { describe, expect, it } from "vitest";
import {
  pushPreferenceColumn,
  pushRetryDelay,
  validPushEndpoint,
  validPushKey,
} from "./push";

describe("push helpers", () => {
  it("accepts only HTTPS push endpoints", () => {
    expect(validPushEndpoint("https://push.example.test/subscriptions/1234567890")).toBe(true);
    expect(validPushEndpoint("http://push.example.test/subscriptions/1234567890")).toBe(false);
    expect(validPushEndpoint("not a URL")).toBe(false);
  });

  it("validates URL-safe subscription keys", () => {
    expect(validPushKey("abcdefghijklmnopqrstuvwxyz", 20)).toBe(true);
    expect(validPushKey("key with spaces", 8)).toBe(false);
    expect(validPushKey("short", 8)).toBe(false);
  });

  it("maps categories and caps exponential retries at an hour", () => {
    expect(pushPreferenceColumn("task_assigned")).toBe("task_assignments");
    expect(pushPreferenceColumn("task_due")).toBe("task_due");
    expect(pushPreferenceColumn("household_task_due")).toBe("household_tasks");
    expect(pushRetryDelay(1)).toBe(2);
    expect(pushRetryDelay(20)).toBe(60);
  });
});
