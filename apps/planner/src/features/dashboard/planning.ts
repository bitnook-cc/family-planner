import { taskRule } from "../../integrations/responsibilities";
import type { ResponsibilityTask } from "../../integrations/responsibilities";
import { isScheduledOn } from "../responsibilities/recurrence";
import { addDateDays } from "../../lib/time";

export type TaskFilter = "open" | "today" | "overdue" | "upcoming" | "completed" | "all";
export function taskOverdue(task: ResponsibilityTask, date: string, time: string) {
  if (task.completed) return false;
  if (task.recurrence !== "none") return task.scheduledToday && Boolean(task.dueTime && task.dueTime < time);
  return Boolean(task.dueDate && (task.dueDate < date || (task.dueDate === date && task.dueTime && task.dueTime < time)));
}
export function taskMatches(task: ResponsibilityTask, filter: TaskFilter, profile: string, query: string, date: string, time: string) {
  const leaves = task.subtasks.length ? task.subtasks.map((s) => ({ ids: s.effectiveProfileIds, title: s.title })) : [{ ids: task.profileIds, title: task.title }];
  if (profile !== "all" && !leaves.some((s) => profile === "household" ? !s.ids.length : s.ids.includes(profile))) return false;
  if (query.trim() && ![task.title, task.notes ?? "", ...leaves.map((s) => s.title)].join(" ").toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())) return false;
  if (filter === "completed") return task.completed;
  if (filter === "all") return true;
  if (filter === "upcoming") return task.recurrence !== "none"
    ? Array.from({ length: 7 }, (_, index) => addDateDays(date, index + 1)).some((day) => scheduledTomorrow(task, day))
    : !task.completed && Boolean(task.dueDate && task.dueDate > date);
  if (task.completed) return false;
  if (filter === "today") return task.scheduledToday;
  if (filter === "overdue") return taskOverdue(task, date, time);
  return true;
}
export function scheduledTomorrow(task: ResponsibilityTask, tomorrow: string) {
  if (task.recurrence === "none") return !task.completed && task.dueDate === tomorrow;
  const rule = taskRule(task);
  // A completed after-completion task comes round again N days after today's completion.
  if (task.recurrence === "after_completion" && task.completed) rule.lastCompletedOn = task.occurrenceDate;
  return isScheduledOn(rule, task.scheduleStartsOn ?? task.dueDate ?? task.occurrenceDate, tomorrow);
}
