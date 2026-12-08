/**
 * Pure mapping from Homebase tasks to events in the household's dedicated
 * "Homebase" Google Calendar. Phones and watches subscribed to that calendar
 * then show tasks with native notifications.
 */
import { nearestGoogleEventColour } from "./googleColours.ts";

export type TaskRecurrence =
  | "none"
  | "daily"
  | "weekdays"
  | "weekly"
  | "fortnightly"
  | "monthly"
  | "after_completion";

export interface MirrorTask {
  id: string;
  title: string;
  notes?: string | null;
  due_date?: string | null;
  due_time?: string | null;
  recurrence?: string | null;
  recurrence_weekdays?: number[] | null;
  recurrence_monthly?: "date" | "weekday" | null;
  recurrence_interval_days?: number | null;
  alert?: boolean | null;
  rotate_assignees?: boolean | null;
  parent_task_id?: string | null;
  created_at: string;
}

export interface MirrorPerson {
  name: string;
  colour: string;
}

export interface MirrorCompletion {
  occurrence_date: string;
  completed_at?: string | null;
}

export interface MirrorContext {
  timeZone: string;
  /** Today's date in the household time zone (YYYY-MM-DD). */
  today: string;
  appUrl: string;
  assignees: MirrorPerson[];
  completions: MirrorCompletion[];
  colourByPerson: boolean;
}

type EventTime = { date?: string | null; dateTime?: string | null; timeZone?: string | null };

export interface MirrorEvent {
  id: string;
  status: "confirmed";
  summary: string;
  description: string;
  start: EventTime;
  end: EventTime;
  recurrence: string[];
  reminders: { useDefault: false; overrides: { method: "popup"; minutes: number }[] };
  transparency: "transparent";
  colorId?: string;
  extendedProperties: { private: Record<string, string> };
}

export const MIRROR_TASK_PROPERTY = "homebaseTaskId";
export const DEFAULT_TASK_EVENT_MINUTES = 15;
const DAY_CODES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"] as const;

/** Deterministic Google event id (base32hex alphabet) so retries are idempotent. */
export function mirrorEventId(taskId: string) {
  return `hb${taskId.replaceAll("-", "").toLowerCase()}`;
}

export function localDate(instant: string | Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(typeof instant === "string" ? new Date(instant) : instant);
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function asUtc(date: string) {
  return new Date(`${date}T00:00:00Z`);
}

export function addDays(date: string, days: number) {
  const value = asUtc(date);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function weekday(date: string) {
  return asUtc(date).getUTCDay();
}

function validDate(value?: string | null): value is string {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(asUtc(value).getTime()));
}

function recurrenceOf(task: MirrorTask): TaskRecurrence {
  const value = task.recurrence ?? "none";
  return (["none", "daily", "weekdays", "weekly", "fortnightly", "monthly", "after_completion"] as const)
    .includes(value as TaskRecurrence) ? value as TaskRecurrence : "none";
}

function weekdaysFor(task: MirrorTask, start: string) {
  const days = (task.recurrence_weekdays ?? []).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6);
  return days.length ? [...new Set(days)].sort((a, b) => a - b) : [weekday(start)];
}

/** The first date on or after `start` that the task's weekly pattern includes. */
function alignToWeekdays(start: string, days: number[]) {
  for (let offset = 0; offset < 7; offset += 1) {
    const candidate = addDays(start, offset);
    if (days.includes(weekday(candidate))) return candidate;
  }
  return start;
}

/** Where the series (or single event) starts, or null when the task is undated. */
export function mirrorStartDate(task: MirrorTask, context: Pick<MirrorContext, "timeZone" | "today" | "completions">) {
  const recurrence = recurrenceOf(task);
  if (recurrence === "none") return validDate(task.due_date) ? task.due_date : null;
  const base = validDate(task.due_date) ? task.due_date : localDate(task.created_at, context.timeZone);
  if (recurrence === "after_completion") {
    const interval = Math.max(1, Math.round(task.recurrence_interval_days ?? 7));
    const latest = context.completions
      .filter((completion) => completion.occurrence_date >= base)
      .map((completion) => completion.completed_at
        ? localDate(completion.completed_at, context.timeZone)
        : completion.occurrence_date)
      .sort()
      .at(-1);
    return latest ? addDays(latest, interval) : base;
  }
  if (recurrence === "weekdays") return alignToWeekdays(base, [1, 2, 3, 4, 5]);
  if (recurrence === "weekly" || recurrence === "fortnightly") {
    return alignToWeekdays(base, weekdaysFor(task, base));
  }
  return base;
}

/** RFC 5545 rule for the task's recurrence, starting at `start`. */
export function recurrenceRule(task: MirrorTask, start: string): string | null {
  const recurrence = recurrenceOf(task);
  if (recurrence === "daily") return "RRULE:FREQ=DAILY";
  if (recurrence === "weekdays") return "RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR";
  if (recurrence === "weekly" || recurrence === "fortnightly") {
    const days = weekdaysFor(task, validDate(task.due_date) ? task.due_date : start).map((day) => DAY_CODES[day]).join(",");
    return `RRULE:FREQ=WEEKLY;${recurrence === "fortnightly" ? "INTERVAL=2;" : ""}BYDAY=${days}`;
  }
  if (recurrence === "monthly") {
    const dayOfMonth = asUtc(start).getUTCDate();
    if (task.recurrence_monthly === "weekday") {
      const nth = Math.ceil(dayOfMonth / 7);
      return `RRULE:FREQ=MONTHLY;BYDAY=${nth >= 5 ? -1 : nth}${DAY_CODES[weekday(start)]}`;
    }
    // Clamp to the last day of short months, matching the app (e.g. the 31st → 30 Apr, 28 Feb).
    if (dayOfMonth > 28) {
      const days = Array.from({ length: dayOfMonth - 27 }, (_, index) => 28 + index).join(",");
      return `RRULE:FREQ=MONTHLY;BYMONTHDAY=${days};BYSETPOS=-1`;
    }
    return `RRULE:FREQ=MONTHLY;BYMONTHDAY=${dayOfMonth}`;
  }
  return null;
}

function timedRange(date: string, time: string, minutes: number) {
  const [hours, mins] = time.split(":").map((part) => Number.parseInt(part, 10));
  const startMinutes = hours * 60 + mins;
  const endMinutes = startMinutes + minutes;
  const endDate = addDays(date, Math.floor(endMinutes / 1440));
  const wrapped = endMinutes % 1440;
  const pad = (value: number) => String(value).padStart(2, "0");
  return {
    start: `${date}T${pad(hours)}:${pad(mins)}:00`,
    end: `${endDate}T${pad(Math.floor(wrapped / 60))}:${pad(wrapped % 60)}:00`,
  };
}

function description(task: MirrorTask, context: MirrorContext) {
  const lines: string[] = [];
  if (task.notes?.trim()) lines.push(task.notes.trim(), "");
  const names = context.assignees.map((person) => person.name).filter(Boolean);
  if (names.length) {
    lines.push(`${task.rotate_assignees && names.length > 1 ? "Takes turns" : "Assigned"}: ${names.join(", ")}`);
  }
  lines.push(`Open in Homebase: ${new URL("/tasks", context.appUrl).toString()}`);
  return lines.join("\n");
}

/**
 * The Google event a task should appear as, or null when it is not mirrored
 * (subtasks, undated one-off tasks, and completed one-off tasks).
 */
export function mirroredTaskEvent(task: MirrorTask, context: MirrorContext): MirrorEvent | null {
  if (task.parent_task_id) return null;
  const recurrence = recurrenceOf(task);
  if (recurrence === "none" && context.completions.length) return null;
  const start = mirrorStartDate(task, context);
  if (!start) return null;

  const time = task.due_time && /^\d{2}:\d{2}/.test(task.due_time) ? task.due_time.slice(0, 5) : null;
  const range = time ? timedRange(start, time, DEFAULT_TASK_EVENT_MINUTES) : null;
  const rule = recurrenceRule(task, start);
  const firstAssignee = context.assignees[0];
  const colorId = context.colourByPerson && firstAssignee ? nearestGoogleEventColour(firstAssignee.colour) : null;
  const reminderMinutes = task.alert ? 0 : time ? 10 : null;

  return {
    id: mirrorEventId(task.id),
    status: "confirmed",
    summary: task.title.trim(),
    description: description(task, context),
    start: range ? { dateTime: range.start, timeZone: context.timeZone } : { date: start },
    end: range ? { dateTime: range.end, timeZone: context.timeZone } : { date: addDays(start, 1) },
    recurrence: rule ? [rule] : [],
    reminders: {
      useDefault: false,
      overrides: reminderMinutes === null ? [] : [{ method: "popup", minutes: reminderMinutes }],
    },
    transparency: "transparent",
    ...(colorId ? { colorId } : {}),
    extendedProperties: { private: { [MIRROR_TASK_PROPERTY]: task.id } },
  };
}

/** Stable fingerprint of what was last written to Google for a task. */
export async function mirrorHash(calendarId: string, event: MirrorEvent) {
  const bytes = new TextEncoder().encode(JSON.stringify([calendarId, event]));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Google Calendar settings page for a calendar, where it can be shared. */
export function calendarSettingsUrl(calendarId: string) {
  const encoded = btoa(calendarId).replace(/=+$/, "");
  return `https://calendar.google.com/calendar/u/0/r/settings/calendar/${encoded}`;
}
