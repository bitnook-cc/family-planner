import { describe, expect, it } from "vitest";
import { isScheduledOn, occurrenceDate } from "./recurrence";

describe("responsibility recurrence", () => {
  it("starts recurring items on their configured date", () => {
    expect(isScheduledOn("daily", "2026-08-17", "2026-08-16")).toBe(false);
    expect(isScheduledOn("daily", "2026-08-17", "2026-08-17")).toBe(true);
  });

  it("schedules weekday and weekly routines", () => {
    expect(isScheduledOn("weekdays", "2026-08-17", "2026-08-22")).toBe(false);
    expect(isScheduledOn("weekdays", "2026-08-17", "2026-08-24")).toBe(true);
    expect(isScheduledOn("weekly", "2026-08-17", "2026-08-24")).toBe(true);
    expect(isScheduledOn("weekly", "2026-08-17", "2026-08-25")).toBe(false);
  });

  it("uses a fresh completion occurrence for recurring items", () => {
    expect(occurrenceDate("daily", "2026-08-01", "2026-08-17")).toBe("2026-08-17");
    expect(occurrenceDate("none", "2026-08-01", "2026-08-17")).toBe("2026-08-01");
  });
});
