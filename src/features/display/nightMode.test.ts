import { afterEach, describe, expect, it } from "vitest";
import { defaultNightMode, driftOffset, inNightWindow, pastMidnight, readNightMode, saveNightMode } from "./nightMode";

describe("night mode schedule", () => {
  afterEach(() => localStorage.clear());

  it("covers a window that crosses midnight", () => {
    expect(inNightWindow("21:29", "21:30", "06:30")).toBe(false);
    expect(inNightWindow("21:30", "21:30", "06:30")).toBe(true);
    expect(inNightWindow("23:59", "21:30", "06:30")).toBe(true);
    expect(inNightWindow("00:00", "21:30", "06:30")).toBe(true);
    expect(inNightWindow("06:29", "21:30", "06:30")).toBe(true);
    expect(inNightWindow("06:30", "21:30", "06:30")).toBe(false);
    expect(inNightWindow("12:00", "21:30", "06:30")).toBe(false);
  });

  it("covers a same-day window and treats equal times as off", () => {
    expect(inNightWindow("13:30", "13:00", "15:00")).toBe(true);
    expect(inNightWindow("15:00", "13:00", "15:00")).toBe(false);
    expect(inNightWindow("12:59", "13:00", "15:00")).toBe(false);
    expect(inNightWindow("10:00", "10:00", "10:00")).toBe(false);
  });

  it("knows when tomorrow morning has become this morning", () => {
    expect(pastMidnight("22:00", "21:30", "06:30")).toBe(false);
    expect(pastMidnight("02:00", "21:30", "06:30")).toBe(true);
    expect(pastMidnight("13:30", "13:00", "15:00")).toBe(false);
  });

  it("drifts within bounds and changes from minute to minute", () => {
    for (let minute = 0; minute < 1440; minute += 7) {
      const { x, y } = driftOffset(minute);
      expect(Math.abs(x)).toBeLessThanOrEqual(1);
      expect(Math.abs(y)).toBeLessThanOrEqual(1);
    }
    expect(driftOffset(100)).not.toEqual(driftOffset(101));
  });

  it("stores settings per device and falls back to defaults", () => {
    expect(readNightMode()).toEqual(defaultNightMode);
    saveNightMode({ enabled: true, start: "22:00", end: "07:00", style: "clock" });
    expect(readNightMode()).toEqual({ enabled: true, start: "22:00", end: "07:00", style: "clock" });
    localStorage.setItem("homebase:wall-night:v1", JSON.stringify({ enabled: true, start: "nope", style: "x" }));
    expect(readNightMode()).toEqual({ ...defaultNightMode, enabled: true });
  });
});
