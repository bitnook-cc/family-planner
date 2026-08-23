import type { HouseholdReminder } from "../../integrations/reminders";
import { isScheduledOn, recurrenceLabel } from "../responsibilities/recurrence";

export function zonedDateTime(now: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-AU", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((candidate) => candidate.type === type)?.value ?? "";
  return {
    date: `${part("year")}-${part("month")}-${part("day")}`,
    time: `${part("hour")}:${part("minute")}`,
  };
}

export function reminderIsDue(
  reminder: HouseholdReminder,
  now: Date,
  timeZone: string,
) {
  if (reminder.acknowledged) return false;
  const current = zonedDateTime(now, timeZone);
  if (reminder.recurrence === "none") {
    return reminder.startsOn < current.date ||
      (reminder.startsOn === current.date && reminder.reminderTime <= current.time);
  }
  return isScheduledOn(reminder.recurrence, reminder.startsOn, current.date) &&
    reminder.reminderTime <= current.time;
}

export function reminderOccurrenceDate(
  reminder: Pick<HouseholdReminder, "recurrence" | "startsOn">,
  today: string,
) {
  return reminder.recurrence === "none" ? reminder.startsOn : today;
}

export function reminderTiming(reminder: HouseholdReminder) {
  const [hours, minutes] = reminder.reminderTime.split(":").map(Number);
  const time = `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${hours >= 12 ? "pm" : "am"}`;
  if (reminder.recurrence === "none") return `${reminder.startsOn} · ${time}`;
  return `${recurrenceLabel(reminder.recurrence)} · ${time}`;
}
