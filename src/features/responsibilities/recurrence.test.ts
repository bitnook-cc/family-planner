import { describe, expect, it } from "vitest";
import {
  afterCompletionDueOn,
  isScheduledOn,
  monthlyOptionLabels,
  nthWeekdayDate,
  occurrenceDate,
  occurrenceIndex,
  recurrenceLabel,
  rotationAssignees,
} from "./recurrence";
import type { RecurrenceRule } from "./recurrence";

// 2026-12-07 is a Monday.
const days = (start: string, count: number) => Array.from({ length: count }, (_, index) =>
  new Date(Date.parse(`${start}T00:00:00Z`) + index * 86_400_000).toISOString().slice(0, 10));
const scheduled = (rule: RecurrenceRule, start: string, from: string, count: number) =>
  days(from, count).filter((date) => isScheduledOn(rule, start, date));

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

  it("repeats weekly on chosen weekdays", () => {
    const rule: RecurrenceRule = { recurrence: "weekly", weekdays: [1, 3, 5] };
    expect(scheduled(rule, "2026-12-07", "2026-12-07", 14)).toEqual([
      "2026-12-07", "2026-12-09", "2026-12-11", "2026-12-14", "2026-12-16", "2026-12-18",
    ]);
    // Empty weekdays keep the start date's weekday (existing weekly rows).
    expect(scheduled({ recurrence: "weekly", weekdays: [] }, "2026-12-08", "2026-12-07", 14)).toEqual(["2026-12-08", "2026-12-15"]);
  });

  it("repeats fortnightly counting from the week of the start date", () => {
    // Start on a Wednesday; Monday of that week is skipped (before start) and the
    // following week is off.
    const rule: RecurrenceRule = { recurrence: "fortnightly", weekdays: [1, 5] };
    expect(scheduled(rule, "2026-12-09", "2026-12-07", 28)).toEqual([
      "2026-12-11", "2026-12-21", "2026-12-25",
    ]);
    // Sunday ends the Monday-based week, so a Sunday start pairs with the next Monday's week off.
    expect(scheduled({ recurrence: "fortnightly" }, "2026-12-13", "2026-12-13", 30)).toEqual(["2026-12-13", "2026-12-27", "2027-01-10"]);
  });

  it("repeats monthly by date, clamping short months", () => {
    const rule: RecurrenceRule = { recurrence: "monthly", monthly: "date" };
    const dates = scheduled(rule, "2027-01-31", "2027-01-01", 120);
    expect(dates).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
    expect(scheduled(rule, "2028-01-30", "2028-02-01", 29)).toEqual(["2028-02-29"]);
  });

  it("repeats monthly on the same nth weekday, with the 5th meaning the last", () => {
    expect(nthWeekdayDate(2026, 12, 2, 2)).toBe("2026-12-08");
    expect(nthWeekdayDate(2027, 2, 2, 5)).toBe("2027-02-23");
    const second = { recurrence: "monthly", monthly: "weekday" } as const;
    expect(scheduled(second, "2026-12-08", "2026-12-01", 80)).toEqual(["2026-12-08", "2027-01-12", "2027-02-09"]);
    // 2026-12-29 is the 5th Tuesday: later months use their last Tuesday.
    expect(scheduled(second, "2026-12-29", "2027-01-01", 59)).toEqual(["2027-01-26", "2027-02-23"]);
  });

  it("repeats a set number of days after the last completion", () => {
    const rule: RecurrenceRule = { recurrence: "after_completion", intervalDays: 3 };
    expect(afterCompletionDueOn(rule, "2026-12-08")).toBe("2026-12-08");
    expect(afterCompletionDueOn({ ...rule, lastCompletedOn: "2026-12-10" }, "2026-12-08")).toBe("2026-12-13");
    expect(isScheduledOn({ ...rule, lastCompletedOn: "2026-12-10" }, "2026-12-08", "2026-12-13")).toBe(true);
    expect(isScheduledOn({ ...rule, lastCompletedOn: "2026-12-10" }, "2026-12-08", "2026-12-12")).toBe(false);
  });

  it("counts occurrences before a date for every rule", () => {
    const count = (rule: RecurrenceRule, start: string, date: string) =>
      days(start, 800).filter((day) => day < date && isScheduledOn(rule, start, day)).length;
    const rules: RecurrenceRule[] = [
      { recurrence: "daily" },
      { recurrence: "weekdays" },
      { recurrence: "weekly", weekdays: [0, 2, 6] },
      { recurrence: "fortnightly", weekdays: [1, 4] },
      { recurrence: "fortnightly" },
      { recurrence: "monthly", monthly: "date" },
      { recurrence: "monthly", monthly: "weekday" },
    ];
    for (const rule of rules) {
      for (const start of ["2026-12-09", "2027-01-31", "2026-12-13"]) {
        for (const date of ["2026-12-01", start, "2027-01-05", "2027-03-01", "2028-02-29"]) {
          expect(occurrenceIndex(rule, start, date), `${rule.recurrence} ${rule.weekdays} ${start} ${date}`).toBe(count(rule, start, date));
        }
      }
    }
    expect(occurrenceIndex({ recurrence: "after_completion", intervalDays: 3, completionCount: 4 }, "2026-12-01", "2026-12-20")).toBe(4);
  });

  it("rotates assignees by occurrence", () => {
    const people = ["anna", "max", "sam"];
    const rule: RecurrenceRule = { recurrence: "weekly", weekdays: [1, 3, 5] };
    const turns = days("2026-12-07", 7).filter((date) => isScheduledOn(rule, "2026-12-07", date))
      .map((date) => rotationAssignees(people, true, rule, "2026-12-07", date)[0]);
    expect(turns).toEqual(["anna", "max", "sam"]);
    // A non-scheduled day shows whoever has the next turn.
    expect(rotationAssignees(people, true, rule, "2026-12-07", "2026-12-08")).toEqual(["max"]);
    expect(rotationAssignees(people, false, rule, "2026-12-07", "2026-12-08")).toEqual(people);
    expect(rotationAssignees(["anna"], true, rule, "2026-12-07", "2026-12-08")).toEqual(["anna"]);
    expect(rotationAssignees(people, true, "none", "2026-12-07", "2026-12-08")).toEqual(people);
    expect(rotationAssignees(people, true, { recurrence: "after_completion", intervalDays: 2, completionCount: 4 }, "2026-12-07", "2026-12-20")).toEqual(["max"]);
  });

  it("describes repeats naturally", () => {
    expect(recurrenceLabel({ recurrence: "weekly", weekdays: [5, 1, 3] }, "2026-12-07")).toBe("Mon, Wed, Fri");
    expect(recurrenceLabel({ recurrence: "weekly", weekdays: [0, 6] }, "2026-12-07")).toBe("Sat, Sun");
    expect(recurrenceLabel({ recurrence: "weekly" }, "2026-12-08")).toBe("Every Tue");
    expect(recurrenceLabel({ recurrence: "fortnightly" }, "2026-12-08")).toBe("Every 2 weeks on Tue");
    expect(recurrenceLabel({ recurrence: "monthly", monthly: "date" }, "2026-12-12")).toBe("Monthly on the 12th");
    expect(recurrenceLabel({ recurrence: "monthly", monthly: "weekday" }, "2026-12-08")).toBe("2nd Tuesday monthly");
    expect(recurrenceLabel({ recurrence: "monthly", monthly: "weekday" }, "2026-12-29")).toBe("Last Tuesday monthly");
    expect(recurrenceLabel({ recurrence: "after_completion", intervalDays: 3 })).toBe("3 days after done");
    expect(recurrenceLabel({ recurrence: "after_completion", intervalDays: 1 })).toBe("1 day after done");
    expect(recurrenceLabel("weekdays")).toBe("Weekdays");
    expect(monthlyOptionLabels("2026-12-12")).toEqual({ date: "On the 12th", weekday: "On the 2nd Saturday" });
    expect(monthlyOptionLabels("2026-12-01").date).toBe("On the 1st");
    expect(monthlyOptionLabels("2026-12-22").date).toBe("On the 22nd");
    expect(monthlyOptionLabels("2026-12-11").date).toBe("On the 11th");
  });
});
