import { describe, expect, it } from "vitest";
import { addDateDays, zonedInstant, zonedParts } from "./time";

describe("household time", () => {
  it("creates the same Sydney event regardless of the browser timezone", () => {
    expect(zonedInstant("2026-09-06", "09:00", "Australia/Sydney").toISOString()).toBe("2026-09-05T23:00:00.000Z");
  });
  it("rejects a nonexistent spring-forward time", () => {
    expect(() => zonedInstant("2026-10-04", "02:30", "Australia/Sydney")).toThrow("does not exist");
  });
  it("selects the earlier occurrence of a repeated fall-back time", () => {
    expect(zonedInstant("2026-04-05", "02:30", "Australia/Sydney").toISOString()).toBe("2026-04-04T15:30:00.000Z");
  });
  it("handles local midnight and month boundaries", () => {
    expect(zonedParts(new Date("2026-09-05T15:00:00Z"), "Australia/Sydney").date).toBe("2026-09-06");
    expect(addDateDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});
