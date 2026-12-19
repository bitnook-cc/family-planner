import { taskScheduledToday } from "../../integrations/responsibilities";
import type { ResponsibilityTask } from "../../integrations/responsibilities";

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

/**
 * An alerted task chimes once its occurrence reaches the due time and stays
 * active until someone marks it done. Overdue one-offs keep alerting.
 */
export function taskAlertIsDue(task: ResponsibilityTask, now: Date, timeZone: string) {
  if (!task.alert || !task.dueTime || task.completed) return false;
  const current = zonedDateTime(now, timeZone);
  if (task.recurrence === "none") {
    return Boolean(task.dueDate) && (task.dueDate! < current.date
      || (task.dueDate === current.date && task.dueTime <= current.time));
  }
  // Completion state belongs to occurrenceDate; wait for the next refresh after midnight.
  if (task.occurrenceDate !== current.date) return false;
  return taskScheduledToday(task, current.date) && task.dueTime <= current.time;
}
