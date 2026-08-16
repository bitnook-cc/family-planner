import type { User } from "@supabase/supabase-js";
import { occurrenceDate, isScheduledOn } from "../features/responsibilities/recurrence";
import type { Recurrence } from "../features/responsibilities/recurrence";
import { supabase } from "./supabase/client";

export interface ResponsibilityTask {
  id: string;
  title: string;
  notes: string | null;
  dueDate: string | null;
  dueTime: string | null;
  recurrence: Recurrence;
  profileIds: string[];
  completed: boolean;
  occurrenceDate: string;
  scheduledToday: boolean;
  timing: string;
}

export interface RoutineChecklistItem {
  id: string;
  title: string;
  position: number;
  profileIds: string[];
  completed: boolean;
  occurrenceDate: string;
}

export interface RoutineChecklist {
  id: string;
  title: string;
  recurrence: Recurrence;
  startsOn: string;
  scheduledToday: boolean;
  items: RoutineChecklistItem[];
}

export interface ResponsibilitiesSnapshot {
  tasks: ResponsibilityTask[];
  checklists: RoutineChecklist[];
}

export interface TaskInput {
  title: string;
  notes?: string;
  dueDate?: string;
  dueTime?: string;
  recurrence: Recurrence;
  profileIds: string[];
}

export interface ChecklistInput {
  title: string;
  recurrence: Recurrence;
  startsOn: string;
}

export interface ChecklistItemInput {
  title: string;
  profileIds: string[];
}

interface TaskRow {
  id: string;
  title: string;
  notes: string | null;
  due_date: string | null;
  due_time: string | null;
  recurrence: Recurrence;
  created_at: string;
}

interface ChecklistRow {
  id: string;
  title: string;
  recurrence: Recurrence;
  starts_on: string;
}

interface ChecklistItemRow {
  id: string;
  checklist_id: string;
  title: string;
  position: number;
  created_at: string;
}

interface AssignmentRow {
  task_id?: string;
  checklist_item_id?: string;
  profile_id: string;
}

interface CompletionRow {
  task_id?: string;
  checklist_item_id?: string;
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

async function replaceTaskAssignments(householdId: string, taskId: string, profileIds: string[]) {
  const client = requireClient();
  const { error: deleteError } = await client
    .from("task_profile_assignments")
    .delete()
    .eq("household_id", householdId)
    .eq("task_id", taskId);
  if (deleteError) throw deleteError;
  if (!profileIds.length) return;
  const { error } = await client.from("task_profile_assignments").insert(
    profileIds.map((profileId) => ({ household_id: householdId, task_id: taskId, profile_id: profileId })),
  );
  if (error) throw error;
}

async function replaceChecklistItemAssignments(
  householdId: string,
  itemId: string,
  profileIds: string[],
) {
  const client = requireClient();
  const { error: deleteError } = await client
    .from("checklist_item_profile_assignments")
    .delete()
    .eq("household_id", householdId)
    .eq("checklist_item_id", itemId);
  if (deleteError) throw deleteError;
  if (!profileIds.length) return;
  const { error } = await client.from("checklist_item_profile_assignments").insert(
    profileIds.map((profileId) => ({
      household_id: householdId,
      checklist_item_id: itemId,
      profile_id: profileId,
    })),
  );
  if (error) throw error;
}

export async function getResponsibilitiesSnapshot(
  householdId: string,
  today: string,
): Promise<ResponsibilitiesSnapshot> {
  const client = requireClient();
  const [tasksResult, checklistsResult, itemsResult, taskAssignmentsResult, itemAssignmentsResult] =
    await Promise.all([
      client.from("tasks").select("id, title, notes, due_date, due_time, recurrence, created_at")
        .eq("household_id", householdId).order("created_at"),
      client.from("checklists").select("id, title, recurrence, starts_on")
        .eq("household_id", householdId).order("created_at"),
      client.from("checklist_items").select("id, checklist_id, title, position, created_at")
        .eq("household_id", householdId).order("position"),
      client.from("task_profile_assignments").select("task_id, profile_id")
        .eq("household_id", householdId),
      client.from("checklist_item_profile_assignments").select("checklist_item_id, profile_id")
        .eq("household_id", householdId),
    ]);
  for (const result of [tasksResult, checklistsResult, itemsResult, taskAssignmentsResult, itemAssignmentsResult]) {
    if (result.error) throw result.error;
  }

  const taskRows = (tasksResult.data ?? []) as TaskRow[];
  const checklistRows = (checklistsResult.data ?? []) as ChecklistRow[];
  const itemRows = (itemsResult.data ?? []) as ChecklistItemRow[];
  const taskDates = [...new Set(taskRows.map((task) => occurrenceDate(
    task.recurrence,
    startDate(task.due_date, task.created_at),
    today,
  )))];
  const itemDates = [...new Set(checklistRows.map((checklist) =>
    occurrenceDate(checklist.recurrence, checklist.starts_on, today)))];

  const [taskCompletionsResult, itemCompletionsResult] = await Promise.all([
    taskDates.length
      ? client.from("task_completions").select("task_id, occurrence_date")
          .eq("household_id", householdId).in("occurrence_date", taskDates)
      : Promise.resolve({ data: [], error: null }),
    itemDates.length
      ? client.from("checklist_item_completions").select("checklist_item_id, occurrence_date")
          .eq("household_id", householdId).in("occurrence_date", itemDates)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (taskCompletionsResult.error) throw taskCompletionsResult.error;
  if (itemCompletionsResult.error) throw itemCompletionsResult.error;

  const taskAssignments = (taskAssignmentsResult.data ?? []) as AssignmentRow[];
  const itemAssignments = (itemAssignmentsResult.data ?? []) as AssignmentRow[];
  const taskCompletions = (taskCompletionsResult.data ?? []) as CompletionRow[];
  const itemCompletions = (itemCompletionsResult.data ?? []) as CompletionRow[];
  const tasks = taskRows.map((task): ResponsibilityTask => {
    const startsOn = startDate(task.due_date, task.created_at);
    const occurrence = occurrenceDate(task.recurrence, startsOn, today);
    return {
      id: task.id,
      title: task.title,
      notes: task.notes,
      dueDate: task.due_date,
      dueTime: task.due_time?.slice(0, 5) ?? null,
      recurrence: task.recurrence,
      profileIds: taskAssignments.filter((item) => item.task_id === task.id).map((item) => item.profile_id),
      completed: taskCompletions.some((item) => item.task_id === task.id && item.occurrence_date === occurrence),
      occurrenceDate: occurrence,
      scheduledToday: task.recurrence === "none"
        ? (!task.due_date || task.due_date <= today)
        : isScheduledOn(task.recurrence, startsOn, today),
      timing: taskTiming(task, today),
    };
  });

  const checklists = checklistRows.map((checklist): RoutineChecklist => {
    const occurrence = occurrenceDate(checklist.recurrence, checklist.starts_on, today);
    return {
      id: checklist.id,
      title: checklist.title,
      recurrence: checklist.recurrence,
      startsOn: checklist.starts_on,
      scheduledToday: checklist.recurrence === "none"
        ? checklist.starts_on <= today
        : isScheduledOn(checklist.recurrence, checklist.starts_on, today),
      items: itemRows.filter((item) => item.checklist_id === checklist.id).map((item) => ({
        id: item.id,
        title: item.title,
        position: item.position,
        profileIds: itemAssignments.filter((assignment) => assignment.checklist_item_id === item.id)
          .map((assignment) => assignment.profile_id),
        completed: itemCompletions.some((completion) =>
          completion.checklist_item_id === item.id && completion.occurrence_date === occurrence),
        occurrenceDate: occurrence,
      })),
    };
  });
  return { tasks, checklists };
}

export async function createTask(householdId: string, user: User, input: TaskInput) {
  const { data, error } = await requireClient().from("tasks").insert({
    household_id: householdId,
    title: input.title.trim(),
    notes: input.notes?.trim() || null,
    due_date: input.dueDate || null,
    due_time: input.dueTime || null,
    recurrence: input.recurrence,
    created_by: user.id,
  }).select("id").single();
  if (error || !data) throw error ?? new Error("Task was not created");
  await replaceTaskAssignments(householdId, data.id as string, input.profileIds);
}

export async function updateTask(householdId: string, taskId: string, input: TaskInput) {
  const { error } = await requireClient().from("tasks").update({
    title: input.title.trim(),
    notes: input.notes?.trim() || null,
    due_date: input.dueDate || null,
    due_time: input.dueTime || null,
    recurrence: input.recurrence,
    updated_at: new Date().toISOString(),
  }).eq("household_id", householdId).eq("id", taskId);
  if (error) throw error;
  await replaceTaskAssignments(householdId, taskId, input.profileIds);
}

export async function deleteTask(householdId: string, taskId: string) {
  const { error } = await requireClient().from("tasks").delete()
    .eq("household_id", householdId).eq("id", taskId);
  if (error) throw error;
}

export async function setTaskCompleted(
  householdId: string,
  user: User,
  taskId: string,
  occurrence: string,
  completed: boolean,
) {
  const client = requireClient();
  const query = client.from("task_completions");
  const { error } = completed
    ? await query.upsert(
        { household_id: householdId, task_id: taskId, occurrence_date: occurrence, completed_by: user.id },
        { onConflict: "task_id,occurrence_date", ignoreDuplicates: true },
      )
    : await query.delete().eq("household_id", householdId).eq("task_id", taskId).eq("occurrence_date", occurrence);
  if (error) throw error;
}

export async function createChecklist(householdId: string, user: User, input: ChecklistInput) {
  const { error } = await requireClient().from("checklists").insert({
    household_id: householdId,
    title: input.title.trim(),
    recurrence: input.recurrence,
    starts_on: input.startsOn,
    created_by: user.id,
  });
  if (error) throw error;
}

export async function updateChecklist(householdId: string, checklistId: string, input: ChecklistInput) {
  const { error } = await requireClient().from("checklists").update({
    title: input.title.trim(),
    recurrence: input.recurrence,
    starts_on: input.startsOn,
    updated_at: new Date().toISOString(),
  }).eq("household_id", householdId).eq("id", checklistId);
  if (error) throw error;
}

export async function deleteChecklist(householdId: string, checklistId: string) {
  const { error } = await requireClient().from("checklists").delete()
    .eq("household_id", householdId).eq("id", checklistId);
  if (error) throw error;
}

export async function createChecklistItem(
  householdId: string,
  checklistId: string,
  position: number,
  input: ChecklistItemInput,
) {
  const { data, error } = await requireClient().from("checklist_items").insert({
    household_id: householdId,
    checklist_id: checklistId,
    title: input.title.trim(),
    position,
  }).select("id").single();
  if (error || !data) throw error ?? new Error("Checklist item was not created");
  await replaceChecklistItemAssignments(householdId, data.id as string, input.profileIds);
}

export async function updateChecklistItem(
  householdId: string,
  itemId: string,
  input: ChecklistItemInput,
) {
  const { error } = await requireClient().from("checklist_items").update({
    title: input.title.trim(),
    updated_at: new Date().toISOString(),
  }).eq("household_id", householdId).eq("id", itemId);
  if (error) throw error;
  await replaceChecklistItemAssignments(householdId, itemId, input.profileIds);
}

export async function deleteChecklistItem(householdId: string, itemId: string) {
  const { error } = await requireClient().from("checklist_items").delete()
    .eq("household_id", householdId).eq("id", itemId);
  if (error) throw error;
}

export async function setChecklistItemCompleted(
  householdId: string,
  user: User,
  itemId: string,
  occurrence: string,
  completed: boolean,
) {
  const client = requireClient();
  const query = client.from("checklist_item_completions");
  const { error } = completed
    ? await query.upsert(
        { household_id: householdId, checklist_item_id: itemId, occurrence_date: occurrence, completed_by: user.id },
        { onConflict: "checklist_item_id,occurrence_date", ignoreDuplicates: true },
      )
    : await query.delete().eq("household_id", householdId).eq("checklist_item_id", itemId).eq("occurrence_date", occurrence);
  if (error) throw error;
}
