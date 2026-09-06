import type { User } from "@supabase/supabase-js";
import { isScheduledOn, occurrenceDate } from "../features/responsibilities/recurrence";
import type { Recurrence } from "../features/responsibilities/recurrence";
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
  scheduleStartsOn?: string;
  profileIds: string[];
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

function taskTiming(task: TaskRow, today: string) {
  const time = formatTime(task.due_time);
  if (task.recurrence === "daily") return `Every day · ${time}`;
  if (task.recurrence === "weekdays") return `Weekdays · ${time}`;
  if (task.recurrence === "weekly") return `Weekly · ${time}`;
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

export async function getResponsibilitiesSnapshot(
  householdId: string,
  today: string,
): Promise<ResponsibilitiesSnapshot> {
  const client = requireClient();
  const [tasksResult, assignmentsResult] = await Promise.all([
    client.from("tasks")
      .select("id, parent_task_id, title, notes, due_date, due_time, recurrence, assignment_mode, position, created_at")
      .eq("household_id", householdId)
      .order("created_at")
      .order("position"),
    client.from("task_profile_assignments").select("task_id, profile_id")
      .eq("household_id", householdId),
  ]);
  if (tasksResult.error) throw tasksResult.error;
  if (assignmentsResult.error) throw assignmentsResult.error;

  const rows = (tasksResult.data ?? []) as TaskRow[];
  const assignments = (assignmentsResult.data ?? []) as AssignmentRow[];
  const rootRows = rows.filter((task) => task.parent_task_id === null);
  const occurrenceByRoot = new Map(rootRows.map((task) => [
    task.id,
    occurrenceDate(task.recurrence, startDate(task.due_date, task.created_at), today),
  ]));
  const occurrenceDates = [...new Set(occurrenceByRoot.values())];
  const completionsResult = occurrenceDates.length
    ? await client.from("task_completions").select("task_id, occurrence_date")
        .eq("household_id", householdId).in("occurrence_date", occurrenceDates)
    : { data: [], error: null };
  if (completionsResult.error) throw completionsResult.error;
  const completions = (completionsResult.data ?? []) as CompletionRow[];
  const assignedProfiles = (taskId: string) => assignments
    .filter((assignment) => assignment.task_id === taskId)
    .map((assignment) => assignment.profile_id);
  const isCompleted = (taskId: string, occurrence: string) => completions.some(
    (completion) => completion.task_id === taskId && completion.occurrence_date === occurrence,
  );

  const tasks = rootRows.map((root): ResponsibilityTask => {
    const occurrence = occurrenceByRoot.get(root.id) ?? today;
    const rootProfileIds = assignedProfiles(root.id);
    const subtasks = rows
      .filter((task) => task.parent_task_id === root.id)
      .sort((left, right) => left.position - right.position || left.created_at.localeCompare(right.created_at))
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
    return {
      id: root.id,
      title: root.title,
      notes: root.notes,
      dueDate: root.due_date,
      dueTime: root.due_time?.slice(0, 5) ?? null,
      recurrence: root.recurrence,
      scheduleStartsOn: startDate(root.due_date, root.created_at),
      profileIds: rootProfileIds,
      completed: subtasks.length > 0
        ? subtasks.every((subtask) => subtask.completed)
        : isCompleted(root.id, occurrence),
      occurrenceDate: occurrence,
      scheduledToday: root.recurrence === "none"
        ? (!root.due_date || root.due_date <= today)
        : isScheduledOn(root.recurrence, startDate(root.due_date, root.created_at), today),
      timing: taskTiming(root, today),
      subtasks,
    };
  });

  return { tasks };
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
