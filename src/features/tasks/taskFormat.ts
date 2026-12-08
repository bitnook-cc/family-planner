import type { ResponsibilityTask } from "../../integrations/responsibilities";
import { addDateDays } from "../../lib/time";

export function formatClock(time: string | null | undefined) {
  if (!time) return null;
  const [hour, minute] = time.split(":").map(Number);
  if (!Number.isFinite(hour)) return time;
  const suffix = hour >= 12 ? "pm" : "am";
  return `${hour % 12 || 12}:${String(minute ?? 0).padStart(2, "0")} ${suffix}`;
}

export function friendlyDate(date: string, today: string) {
  if (date === today) return "Today";
  if (date === addDateDays(today, 1)) return "Tomorrow";
  if (date === addDateDays(today, -1)) return "Yesterday";
  const value = new Date(`${date}T12:00:00Z`);
  const withinWeek = date > today && date <= addDateDays(today, 6);
  return new Intl.DateTimeFormat("en-AU", withinWeek
    ? { weekday: "long", timeZone: "UTC" }
    : { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(value);
}

const recurrenceNames: Record<string, string> = {
  daily: "Every day",
  weekdays: "Weekdays",
  weekly: "Weekly",
};

/** Human description of when a task is due, e.g. "Tomorrow · 7:00 pm". */
export function describeTaskTiming(task: ResponsibilityTask, today: string) {
  const time = formatClock(task.dueTime);
  if (task.recurrence !== "none") {
    return [recurrenceNames[task.recurrence] ?? "Repeats", time].filter(Boolean).join(" · ");
  }
  if (!task.dueDate) return time ?? "No date";
  return [friendlyDate(task.dueDate, today), time].filter(Boolean).join(" · ");
}

export type TaskBucket = "overdue" | "today" | "upcoming" | "someday" | "done";

export const bucketLabels: Record<TaskBucket, string> = {
  overdue: "Overdue",
  today: "Today",
  upcoming: "Coming up",
  someday: "Any time",
  done: "Done",
};

export function taskBucket(task: ResponsibilityTask, today: string, nowTime: string): TaskBucket {
  if (task.completed) return "done";
  if (task.recurrence !== "none") {
    if (!task.scheduledToday) return "upcoming";
    return task.dueTime && task.dueTime < nowTime.slice(0, 5) ? "overdue" : "today";
  }
  if (!task.dueDate) return "someday";
  if (task.dueDate < today) return "overdue";
  if (task.dueDate === today) return task.dueTime && task.dueTime < nowTime.slice(0, 5) ? "overdue" : "today";
  return "upcoming";
}

export function compareTasks(left: ResponsibilityTask, right: ResponsibilityTask) {
  return (left.dueDate ?? "9999").localeCompare(right.dueDate ?? "9999")
    || (left.dueTime ?? "99").localeCompare(right.dueTime ?? "99")
    || left.title.localeCompare(right.title);
}
