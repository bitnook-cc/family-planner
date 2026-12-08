import { describe, expect, it } from "vitest";
import { setupSteps } from "./setupSteps";
import type { SetupInputs } from "./setupSteps";

const fresh: SetupInputs = {
  demo: false,
  profileCount: 1,
  calendarConnected: false,
  calendarSources: [],
  hasHomeLocation: false,
  pushRegistered: false,
  installed: false,
};
const doneIds = (input: SetupInputs) => setupSteps(input).filter((step) => step.done).map((step) => step.id);

describe("finish setup checklist", () => {
  it("starts with everything to do", () => {
    expect(doneIds(fresh)).toEqual([]);
    expect(setupSteps(fresh).map((step) => step.target)).toContain("push-settings-title");
  });

  it("derives each step from household, calendar, location, push and install state", () => {
    expect(doneIds({ ...fresh, profileCount: 2 })).toEqual(["people"]);
    expect(doneIds({ ...fresh, calendarConnected: true, calendarSources: [{ profileIds: [] }] })).toEqual(["calendar"]);
    expect(doneIds({ ...fresh, calendarConnected: true, calendarSources: [{ profileIds: ["anna"] }] })).toEqual(["calendar", "calendars"]);
    expect(doneIds({ ...fresh, calendarConnected: true, calendarSources: [{ profileIds: [] }, { profileIds: [] }] })).toEqual(["calendar", "calendars"]);
    expect(doneIds({ ...fresh, calendarSources: [{ profileIds: ["anna"] }] })).toEqual([]);
    expect(doneIds({ ...fresh, hasHomeLocation: true, pushRegistered: true, installed: true })).toEqual(["location", "notifications", "install"]);
  });

  it("treats demo data as a connected calendar and location", () => {
    expect(doneIds({ ...fresh, demo: true, profileCount: 3 })).toEqual(["people", "calendar", "calendars", "location"]);
  });
});
