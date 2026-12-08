import type { User } from "@supabase/supabase-js";
import {
  afterCompletionDueOn,
  isScheduledOn,
  occurrenceDate,
  recurrenceLabel,
  rotationAssignees,
} from "../features/responsibilities/recurrence";
import type { MonthlyMode, Recurrence, RecurrenceRule } from "../features/responsibilities/recurrence";
import { dispatchPushNotifications } from "./pushNotifications";
import { supabase } from "./supabase/client";

export type TaskAssignmentMode = "inherit" | "household" | "explicit";

export interface ResponsibilitySubtask {
  id: string;
  title: string;
  position: number;
  assignmentMode: TaskAssignmentMode;
  profileIds: string[];
  effectiveProfileIds: string[];
  completed: boolean;
  occurrenceDate: string;
}

export interface ResponsibilityTask {
  id: string;
  title: string;
  notes: string | null;
  dueDate: string | null;
  dueTime: string | null;
  recurrence: Recurrence;
  /** weekly/fortnightly days (0 = Sun); null means the start date's weekday. */
  recurrenceWeekdays?: number[] | null;
  recurrenceMonthly?: MonthlyMode;
  recurrenceIntervalDays?: number | null;
  /** after_completion: latest completed occurrence. */
  lastCompletedOn?: string | null;
  /** after_completion: completed occurrences before this one (rotation index). */
  completionCount?: number;
  /** Chimes on the wall and pushes when due (merged reminders). */
  alert?: boolean;
  /** Assigned profiles take turns, one per occurrence. */
  rotateAssignees?: boolean;
  scheduleStartsOn?: string;
  /** Who is responsible for this occurrence (the rotated person when taking turns). */
  profileIds: string[];
  /** Everyone assigned to the task (the rotation pool). Defaults to profileIds. */
  assignedProfileIds?: string[];
  completed: boolean;
  occurrenceDate: string;
  scheduledToday: boolean;
  timing: string;
  subtasks: ResponsibilitySubtask[];
}

export interface ResponsibilitiesSnapshot {
  tasks: ResponsibilityTask[];
}

export interface SubtaskInput {
  id?: string;
  title: string;
  assignmentMode: TaskAssignmentMode;
  profileIds: string[];
}

export interface TaskInput {
  operationId?: string;
  title: string;
  notes?: string;
  dueDate?: string;
  dueTime?: string;
  recurrence: Recurrence;
  recurrenceWeekdays?: number[] | null;
  recurrenceMonthly?: MonthlyMode;
  recurrenceIntervalDays?: number | null;
  alert?: boolean;
  rotateAssignees?: boolean;
  profileIds: string[];
  subtasks: SubtaskInput[];
}

interface TaskRow {
  id: string;
  parent_task_id: string | null;
  title: string;
  notes: string | null;
  due_date: string | null;
  due_time: string | null;
  recurrence: Recurrence;
  recurrence_weekdays: number[] | null;
  recurrence_monthly: MonthlyMode;
  recurrence_interval_days: number | null;
  alert: boolean;
  rotate_assignees: boolean;
  assignment_mode: TaskAssignmentMode;
  position: number;
  created_at: string;
}

interface AssignmentRow {
  task_id: string;
  profile_id: string;
}

interface CompletionRow {
  task_id: string;
  occurrence_date: string;
}

function requireClient() {
  if (!supabase) throw new Error("Supabase is not configured");
  return supabase;
}

function startDate(value: string | null, createdAt: string) {
  return value ?? createdAt.slice(0, 10);
}

function formatTime(value: string | null) {
  if (!value) return "Any time";
  const [hours, minutes] = value.split(":").map(Number);
  const period = hours >= 12 ? "pm" : "am";
  const hour = hours % 12 || 12;
  return `${hour}:${String(minutes).padStart(2, "0")} ${period}`;
}

function rowRule(task: TaskRow): RecurrenceRule {
  return {
    recurrence: task.recurrence,
    weekdays: task.recurrence_weekdays,
    monthly: task.recurrence_monthly ?? "date",
    intervalDays: task.recurrence_interval_days,
  };
}

/** The recurrence rule of a mapped task, for the helpers in recurrence.ts. */
export function taskRule(task: ResponsibilityTask): RecurrenceRule {
  return {
    recurrence: task.recurrence,
    weekdays: task.recurrenceWeekdays ?? null,
    monthly: task.recurrenceMonthly ?? "date",
    intervalDays: task.recurrenceIntervalDays ?? null,
    lastCompletedOn: task.lastCompletedOn ?? null,
    completionCount: task.completionCount ?? 0,
  };
}

/** Whether a task's occurrence is on the list for `today`. */
export function taskScheduledToday(task: ResponsibilityTask, today: string, completed = task.completed) {
  if (task.recurrence === "none") return !task.dueDate || task.dueDate <= today;
  const start = task.scheduleStartsOn ?? task.dueDate ?? task.occurrenceDate;
  if (task.recurrence === "after_completion") return completed || afterCompletionDueOn(taskRule(task), start) <= today;
  return isScheduledOn(taskRule(task), start, today);
}

function taskTiming(task: TaskRow, today: string) {
  const time = formatTime(task.due_time);
  if (task.recurrence !== "none") return `${recurrenceLabel(rowRule(task), task.due_date)} · ${time}`;
  if (task.due_date && task.due_date < today) return `Overdue · ${time}`;
  if (task.due_date === today) return `Today · ${time}`;
  if (task.due_date) return `${task.due_date} · ${time}`;
  return time;
}

function subtaskPayload(subtasks: SubtaskInput[]) {
  return subtasks.map((subtask, position) => ({
    ...(subtask.id ? { id: subtask.id } : {}),
    title: subtask.title.trim(),
    position,
    assignmentMode: subtask.assignmentMode,
    profileIds: subtask.assignmentMode === "explicit" ? subtask.profileIds : [],
  }));
}

const taskColumns = [
  "id", "parent_task_id", "title", "notes", "due_date", "due_time", "recurrence",
  "recurrence_weekdays", "recurrence_monthly", "recurrence_interval_days", "alert", "rotate_assignees",
  "assignment_mode", "position", "created_at",
].join(", ");

export async function getResponsibilitiesSnapshot(
  householdId: string,
  today: string,
): Promise<ResponsibilitiesSnapshot> {
  const client = requireClient();
  const [tasksResult, assignmentsResult, profilesResult] = await Promise.all([
    client.from("tasks")
      .select(taskColumns)
      .eq("household_id", householdId)
      .order("created_at")
      .order("position"),
    client.from("task_profile_assignments").select("task_id, profile_id")
      .eq("household_id", householdId),
    client.from("profiles").select("id")
      .eq("household_id", householdId)
      .order("created_at")
      .order("id"),
  ]);
  if (tasksResult.error) throw tasksResult.error;
  if (assignmentsResult.error) throw assignmentsResult.error;
  if (profilesResult.error) throw profilesResult.error;

  const rows = (tasksResult.data ?? []) as unknown as TaskRow[];
  const assignments = (assignmentsResult.data ?? []) as AssignmentRow[];
  const profileOrder = new Map(((profilesResult.data ?? []) as Array<{ id: string }>)
    .map((profile, index) => [profile.id, index]));
  const rootRows = rows.filter((task) => task.parent_task_id === null);
  const childrenOf = (rootId: string) => rows
    .filter((task) => task.parent_task_id === rootId)
    .sort((left, right) => left.position - right.position || left.created_at.localeCompare(right.created_at));
  const leafIds = (root: TaskRow) => {
    const children = childrenOf(root.id);
    return children.length ? children.map((child) => child.id) : [root.id];
  };
  const occurrenceByRoot = new Map(rootRows.map((task) => [
    task.id,
    occurrenceDate(task.recurrence, startDate(task.due_date, task.created_at), today),
  ]));
  const occurrenceDates = [...new Set(occurrenceByRoot.values())];
  const afterCompletionLeafIds = rootRows
    .filter((task) => task.recurrence === "after_completion")
    .flatMap(leafIds);
  const [completionsResult, historyResult] = await Promise.all([
    occurrenceDates.length
      ? client.from("task_completions").select("task_id, occurrence_date")
          .eq("household_id", householdId).in("occurrence_date", occurrenceDates)
      : Promise.resolve({ data: [], error: null }),
    afterCompletionLeafIds.length
      ? client.from("task_completions").select("task_id, occurrence_date")
          .eq("household_id", householdId).in("task_id", afterCompletionLeafIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (completionsResult.error) throw completionsResult.error;
  if (historyResult.error) throw historyResult.error;
  const completions = (completionsResult.data ?? []) as CompletionRow[];
  const history = (historyResult.data ?? []) as CompletionRow[];
  const assignedProfiles = (taskId: string) => assignments
    .filter((assignment) => assignment.task_id === taskId)
    .map((assignment) => assignment.profile_id)
    .sort((left, right) => (profileOrder.get(left) ?? Infinity) - (profileOrder.get(right) ?? Infinity)
      || left.localeCompare(right));
  const isCompleted = (taskId: string, occurrence: string) => completions.some(
    (completion) => completion.task_id === taskId && completion.occurrence_date === occurrence,
  );
  /** Dates on which every leaf of a root was completed (mirrors task_completed_occurrences). */
  const completedOccurrences = (root: TaskRow) => {
    const leaves = leafIds(root);
    const byDate = new Map<string, Set<string>>();
    for (const completion of history) {
      if (!leaves.includes(completion.task_id)) continue;
      byDate.set(completion.occurrence_date, (byDate.get(completion.occurrence_date) ?? new Set()).add(completion.task_id));
    }
    return [...byDate].filter(([, ids]) => ids.size === leaves.length).map(([date]) => date).sort();
  };

  const tasks = rootRows.map((root): ResponsibilityTask => {
    const occurrence = occurrenceByRoot.get(root.id) ?? today;
    const start = startDate(root.due_date, root.created_at);
    const done = root.recurrence === "after_completion" ? completedOccurrences(root) : [];
    const rule: RecurrenceRule = {
      ...rowRule(root),
      lastCompletedOn: done.at(-1) ?? null,
      completionCount: done.filter((date) => date < occurrence).length,
    };
    const assignedProfileIds = assignedProfiles(root.id);
    const rootProfileIds = rotationAssignees(assignedProfileIds, root.rotate_assignees, rule, start, occurrence);
    const subtasks = childrenOf(root.id)
      .map((subtask): ResponsibilitySubtask => {
        const profileIds = assignedProfiles(subtask.id);
        return {
          id: subtask.id,
          title: subtask.title,
          position: subtask.position,
          assignmentMode: subtask.assignment_mode,
          profileIds,
          effectiveProfileIds: subtask.assignment_mode === "inherit" ? rootProfileIds : profileIds,
          completed: isCompleted(subtask.id, occurrence),
          occurrenceDate: occurrence,
        };
      });
    const task: ResponsibilityTask = {
      id: root.id,
      title: root.title,
      notes: root.notes,
      dueDate: root.due_date,
      dueTime: root.due_time?.slice(0, 5) ?? null,
      recurrence: root.recurrence,
      recurrenceWeekdays: root.recurrence_weekdays?.length ? root.recurrence_weekdays : null,
      recurrenceMonthly: root.recurrence_monthly ?? "date",
      recurrenceIntervalDays: root.recurrence_interval_days,
      lastCompletedOn: rule.lastCompletedOn,
      completionCount: rule.completionCount,
      alert: root.alert,
      rotateAssignees: root.rotate_assignees,
      scheduleStartsOn: start,
      profileIds: rootProfileIds,
      assignedProfileIds,
      completed: subtasks.length > 0
        ? subtasks.every((subtask) => subtask.completed)
        : isCompleted(root.id, occurrence),
      occurrenceDate: occurrence,
      scheduledToday: false,
      timing: taskTiming(root, today),
      subtasks,
    };
    return { ...task, scheduledToday: taskScheduledToday(task, today) };
  });

  return { tasks };
}

function rulePayload(input: TaskInput) {
  return {
    task_recurrence_weekdays: (input.recurrence === "weekly" || input.recurrence === "fortnightly")
      && input.recurrenceWeekdays?.length ? input.recurrenceWeekdays : null,
    task_recurrence_monthly: input.recurrence === "monthly" ? input.recurrenceMonthly ?? "date" : "date",
    task_recurrence_interval_days: input.recurrence === "after_completion" ? input.recurrenceIntervalDays ?? 1 : null,
    task_alert: Boolean(input.alert && input.dueTime),
    task_rotate_assignees: Boolean(input.rotateAssignees && input.recurrence !== "none" && input.profileIds.length >= 2),
  };
}

export async function createTask(householdId: string, _user: User, input: TaskInput) {
  const { error } = await requireClient().rpc("create_task_command", {
    operation_id: input.operationId ?? crypto.randomUUID(),
    target_household_id: householdId,
    task_title: input.title.trim(),
    task_notes: input.notes?.trim() ?? "",
    task_due_date: input.dueDate || null,
    task_due_time: input.dueTime || null,
    task_recurrence: input.recurrence,
    assigned_profile_ids: input.profileIds,
    task_subtasks: subtaskPayload(input.subtasks),
    ...rulePayload(input),
  });
  if (error) throw error;
  await dispatchPushNotifications(householdId).catch(() => undefined);
}

export async function updateTask(householdId: string, taskId: string, input: TaskInput) {
  const { error } = await requireClient().rpc("update_task_with_assignments", {
    target_household_id: householdId,
    target_task_id: taskId,
    task_title: input.title.trim(),
    task_notes: input.notes?.trim() ?? "",
    task_due_date: input.dueDate || null,
    task_due_time: input.dueTime || null,
    task_recurrence: input.recurrence,
    assigned_profile_ids: input.profileIds,
    task_subtasks: subtaskPayload(input.subtasks),
    ...rulePayload(input),
  });
  if (error) throw error;
  await dispatchPushNotifications(householdId).catch(() => undefined);
}

export async function deleteTask(householdId: string, taskId: string) {
  const { error } = await requireClient().from("tasks").delete()
    .eq("household_id", householdId).eq("id", taskId);
  if (error) throw error;
}

export async function setTaskCompleted(
  householdId: string,
  user: User,
  taskId: string | string[],
  occurrence: string,
  completed: boolean,
) {
  const client = requireClient();
  const query = client.from("task_completions");
  const rows = (Array.isArray(taskId) ? taskId : [taskId]).map((id) => ({
    household_id: householdId, task_id: id, occurrence_date: occurrence, completed_by: user.id,
  }));
  if (!rows.length) return;
  const { error } = completed
    ? await query.upsert(
        Array.isArray(taskId) ? rows : rows[0],
        { onConflict: "task_id,occurrence_date", ignoreDuplicates: true },
      )
    : Array.isArray(taskId)
      ? await query.delete().eq("household_id", householdId).in("task_id", taskId).eq("occurrence_date", occurrence)
      : await query.delete().eq("household_id", householdId).eq("task_id", taskId).eq("occurrence_date", occurrence);
  if (error) throw error;
}
