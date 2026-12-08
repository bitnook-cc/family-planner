/**
 * Task recurrence. Mirrors the SQL helpers in
 * supabase/migrations/20261208100000_task_recurrence_alerts.sql — keep both in step.
 *
 * - The start date is the task's due date (or its creation date when a repeating
 *   task has no date).
 * - weekly / fortnightly use `weekdays` (0 = Sun … 6 = Sat); empty means the
 *   start date's weekday. Fortnights count from the (Monday-based) week of the start.
 * - monthly "date" repeats on the start's day of month (clamped to short months);
 *   "weekday" repeats on the same nth weekday (a 5th weekday means the last one).
 * - after_completion is due `intervalDays` after the last completion (first due = start).
 */
export type Recurrence =
  | "none"
  | "daily"
  | "weekdays"
  | "weekly"
  | "fortnightly"
  | "monthly"
  | "after_completion";

export type MonthlyMode = "date" | "weekday";

export interface RecurrenceRule {
  recurrence: Recurrence;
  weekdays?: number[] | null;
  monthly?: MonthlyMode;
  intervalDays?: number | null;
  /** after_completion: the latest completed occurrence date. */
  lastCompletedOn?: string | null;
  /** after_completion: completions recorded before the occurrence (rotation index). */
  completionCount?: number;
}

export type RuleLike = Recurrence | RecurrenceRule;

const dayMs = 86_400_000;
const weekdayShort = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const weekdayLong = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const ordinals = ["1st", "2nd", "3rd", "4th", "Last"];

function toRule(rule: RuleLike): RecurrenceRule {
  return typeof rule === "string" ? { recurrence: rule } : rule;
}

function dayNumber(date: string) {
  return Math.floor(Date.parse(`${date}T00:00:00Z`) / dayMs);
}

function fromDayNumber(value: number) {
  return new Date(value * dayMs).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number) {
  return fromDayNumber(dayNumber(date) + days);
}

export function weekdayOf(date: string) {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/** Monday-based week number, used for fortnight parity. */
function weekNumber(date: string) {
  // Day 0 (1970-01-01) was a Thursday; shift so weeks start on Monday.
  return Math.floor((dayNumber(date) + 3) / 7);
}

function daysInMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function iso(year: number, month: number, day: number) {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function parts(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return { year, month, day };
}

export function nthWeekdayOf(date: string) {
  return { nth: Math.ceil(parts(date).day / 7), weekday: weekdayOf(date) };
}

/** The nth (1–4) weekday of a month; 5 or more means the last one. */
export function nthWeekdayDate(year: number, month: number, weekday: number, nth: number) {
  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const first = 1 + ((weekday - firstWeekday + 7) % 7);
  const length = daysInMonth(year, month);
  if (nth < 5) return iso(year, month, first + (nth - 1) * 7);
  let day = first;
  while (day + 7 <= length) day += 7;
  return iso(year, month, day);
}

function monthlyDateIn(rule: RecurrenceRule, start: string, year: number, month: number) {
  if (rule.monthly === "weekday") {
    const { nth, weekday } = nthWeekdayOf(start);
    return nthWeekdayDate(year, month, weekday, nth);
  }
  return iso(year, month, Math.min(parts(start).day, daysInMonth(year, month)));
}

export function effectiveWeekdays(rule: RuleLike, start: string) {
  const { weekdays } = toRule(rule);
  const valid = [...new Set((weekdays ?? []).filter((day) => day >= 0 && day <= 6))].sort((a, b) => a - b);
  return valid.length ? valid : [weekdayOf(start)];
}

/** after_completion: the date the current occurrence falls due. */
export function afterCompletionDueOn(rule: RuleLike, start: string) {
  const value = toRule(rule);
  if (!value.lastCompletedOn) return start;
  return addDays(value.lastCompletedOn, Math.max(1, value.intervalDays ?? 1));
}

export function isScheduledOn(rule: RuleLike, startsOn: string, date: string) {
  const value = toRule(rule);
  if (value.recurrence === "after_completion") return date === afterCompletionDueOn(value, startsOn);
  if (date < startsOn) return false;
  const weekday = weekdayOf(date);
  switch (value.recurrence) {
    case "none": return date === startsOn;
    case "daily": return true;
    case "weekdays": return weekday >= 1 && weekday <= 5;
    case "weekly": return effectiveWeekdays(value, startsOn).includes(weekday);
    case "fortnightly":
      return effectiveWeekdays(value, startsOn).includes(weekday)
        && (weekNumber(date) - weekNumber(startsOn)) % 2 === 0;
    case "monthly": {
      const { year, month } = parts(date);
      return monthlyDateIn(value, startsOn, year, month) === date;
    }
  }
}

/** Repeating tasks complete per calendar day; one-offs complete once. */
export function occurrenceDate(rule: RuleLike, startsOn: string, today: string) {
  return toRule(rule).recurrence === "none" ? startsOn : today;
}

function countWeekday(start: string, date: string, weekday: number, step: 7 | 14) {
  let first = dayNumber(start) + ((weekday - weekdayOf(start) + 7) % 7);
  if (step === 14 && (weekNumber(fromDayNumber(first)) - weekNumber(start)) % 2 !== 0) first += 7;
  const end = dayNumber(date);
  return first < end ? Math.floor((end - first - 1) / step) + 1 : 0;
}

/**
 * How many scheduled occurrences fall before `date` (from the start date).
 * This is the occurrence's position in the schedule, used to rotate assignees.
 */
export function occurrenceIndex(rule: RuleLike, startsOn: string, date: string) {
  const value = toRule(rule);
  if (value.recurrence === "after_completion") return value.completionCount ?? 0;
  if (value.recurrence === "none" || date <= startsOn) return 0;
  switch (value.recurrence) {
    case "daily": return dayNumber(date) - dayNumber(startsOn);
    case "weekdays": return [1, 2, 3, 4, 5].reduce((sum, day) => sum + countWeekday(startsOn, date, day, 7), 0);
    case "weekly":
    case "fortnightly": {
      const step = value.recurrence === "weekly" ? 7 : 14;
      return effectiveWeekdays(value, startsOn).reduce((sum, day) => sum + countWeekday(startsOn, date, day, step), 0);
    }
    case "monthly": {
      const from = parts(startsOn);
      const to = parts(date);
      const months = (to.year - from.year) * 12 + (to.month - from.month);
      return months + (monthlyDateIn(value, startsOn, to.year, to.month) < date ? 1 : 0);
    }
  }
}

/**
 * The profile(s) responsible for one occurrence. With rotation, profiles take
 * turns in the given (household profile) order.
 */
export function rotationAssignees(
  profileIds: string[],
  rotate: boolean,
  rule: RuleLike,
  startsOn: string,
  date: string,
) {
  if (!rotate || profileIds.length < 2 || toRule(rule).recurrence === "none") return profileIds;
  return [profileIds[occurrenceIndex(rule, startsOn, date) % profileIds.length]];
}

function ordinalDay(day: number) {
  const suffix = day % 100 >= 11 && day % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][day % 10] ?? "th";
  return `${day}${suffix}`;
}

export function monthlyOptionLabels(start: string) {
  const { nth, weekday } = nthWeekdayOf(start);
  return {
    date: `On the ${ordinalDay(parts(start).day)}`,
    weekday: `On the ${nth >= 5 ? "last" : ordinals[nth - 1]} ${weekdayLong[weekday]}`,
  };
}

function dayList(days: number[]) {
  // Week reads Monday first.
  return [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((day) => weekdayShort[day]).join(", ");
}

/** Natural description such as "Mon, Wed, Fri" or "2nd Tuesday monthly". */
export function recurrenceLabel(rule: RuleLike, startsOn?: string | null) {
  const value = toRule(rule);
  const days = startsOn ? effectiveWeekdays(value, startsOn) : value.weekdays?.length ? effectiveWeekdays(value, "2000-01-03") : null;
  switch (value.recurrence) {
    case "daily": return "Every day";
    case "weekdays": return "Weekdays";
    case "weekly":
      if (!days) return "Every week";
      if (days.length === 7) return "Every day";
      return days.length === 1 ? `Every ${weekdayShort[days[0]]}` : dayList(days);
    case "fortnightly": return days ? `Every 2 weeks on ${dayList(days)}` : "Every 2 weeks";
    case "monthly": {
      if (!startsOn) return "Every month";
      if (value.monthly === "weekday") {
        const { nth, weekday } = nthWeekdayOf(startsOn);
        return `${nth >= 5 ? "Last" : ordinals[nth - 1]} ${weekdayLong[weekday]} monthly`;
      }
      return `Monthly on the ${ordinalDay(parts(startsOn).day)}`;
    }
    case "after_completion": {
      const interval = value.intervalDays ?? 1;
      return `${interval} day${interval === 1 ? "" : "s"} after done`;
    }
    default: return "One-off";
  }
}
