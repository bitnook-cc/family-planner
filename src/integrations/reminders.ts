import type { User } from "@supabase/supabase-js";
import { isScheduledOn } from "../features/responsibilities/recurrence";
import type { Recurrence } from "../features/responsibilities/recurrence";
import { supabase } from "./supabase/client";

export interface HouseholdReminder {
  id: string;
  title: string;
  notes: string | null;
  startsOn: string;
  reminderTime: string;
  recurrence: Recurrence;
  profileIds: string[];
  occurrenceDate: string;
  scheduledToday: boolean;
  acknowledged: boolean;
  acknowledgedAt: string | null;
}

export interface ReminderInput {
  title: string;
  notes?: string;
  startsOn: string;
  reminderTime: string;
  recurrence: Recurrence;
  profileIds: string[];
}

export interface ReminderSnapshot {
  reminders: HouseholdReminder[];
}

interface ReminderRow {
  id: string;
  title: string;
  notes: string | null;
  starts_on: string;
  reminder_time: string;
  recurrence: Recurrence;
}

interface AssignmentRow {
  reminder_id: string;
  profile_id: string;
}

interface AcknowledgementRow {
  reminder_id: string;
  occurrence_date: string;
  acknowledged_at: string;
}

function requireClient() {
  if (!supabase) throw new Error("Supabase is not configured");
  return supabase;
}

function occurrenceDate(reminder: ReminderRow, today: string) {
  return reminder.recurrence === "none" ? reminder.starts_on : today;
}

async function replaceAssignments(householdId: string, reminderId: string, profileIds: string[]) {
  const client = requireClient();
  const { error: deleteError } = await client
    .from("reminder_profile_assignments")
    .delete()
    .eq("household_id", householdId)
    .eq("reminder_id", reminderId);
  if (deleteError) throw deleteError;
  if (!profileIds.length) return;
  const { error } = await client.from("reminder_profile_assignments").insert(
    profileIds.map((profileId) => ({
      household_id: householdId,
      reminder_id: reminderId,
      profile_id: profileId,
    })),
  );
  if (error) throw error;
}

export async function getReminderSnapshot(
  householdId: string,
  today: string,
): Promise<ReminderSnapshot> {
  const client = requireClient();
  const [remindersResult, assignmentsResult, acknowledgementsResult] = await Promise.all([
    client.from("reminders")
      .select("id, title, notes, starts_on, reminder_time, recurrence")
      .eq("household_id", householdId)
      .order("starts_on")
      .order("reminder_time"),
    client.from("reminder_profile_assignments")
      .select("reminder_id, profile_id")
      .eq("household_id", householdId),
    client.from("reminder_acknowledgements")
      .select("reminder_id, occurrence_date, acknowledged_at")
      .eq("household_id", householdId),
  ]);
  if (remindersResult.error) throw remindersResult.error;
  if (assignmentsResult.error) throw assignmentsResult.error;
  if (acknowledgementsResult.error) throw acknowledgementsResult.error;

  const rows = (remindersResult.data ?? []) as ReminderRow[];
  const assignments = (assignmentsResult.data ?? []) as AssignmentRow[];
  const acknowledgements = (acknowledgementsResult.data ?? []) as AcknowledgementRow[];
  return {
    reminders: rows.map((row) => {
      const occurrence = occurrenceDate(row, today);
      const acknowledgement = acknowledgements.find((item) =>
        item.reminder_id === row.id && item.occurrence_date === occurrence);
      return {
        id: row.id,
        title: row.title,
        notes: row.notes,
        startsOn: row.starts_on,
        reminderTime: row.reminder_time.slice(0, 5),
        recurrence: row.recurrence,
        profileIds: assignments
          .filter((item) => item.reminder_id === row.id)
          .map((item) => item.profile_id),
        occurrenceDate: occurrence,
        scheduledToday: isScheduledOn(row.recurrence, row.starts_on, today),
        acknowledged: Boolean(acknowledgement),
        acknowledgedAt: acknowledgement?.acknowledged_at ?? null,
      };
    }),
  };
}

export async function createReminder(
  householdId: string,
  user: User,
  input: ReminderInput,
) {
  const { data, error } = await requireClient().from("reminders").insert({
    household_id: householdId,
    title: input.title.trim(),
    notes: input.notes?.trim() || null,
    starts_on: input.startsOn,
    reminder_time: input.reminderTime,
    recurrence: input.recurrence,
    created_by: user.id,
  }).select("id").single();
  if (error || !data) throw error ?? new Error("Reminder was not created");
  await replaceAssignments(householdId, data.id as string, input.profileIds);
}

export async function updateReminder(
  householdId: string,
  reminderId: string,
  input: ReminderInput,
) {
  const { error } = await requireClient().from("reminders").update({
    title: input.title.trim(),
    notes: input.notes?.trim() || null,
    starts_on: input.startsOn,
    reminder_time: input.reminderTime,
    recurrence: input.recurrence,
    updated_at: new Date().toISOString(),
  }).eq("household_id", householdId).eq("id", reminderId);
  if (error) throw error;
  await replaceAssignments(householdId, reminderId, input.profileIds);
}

export async function deleteReminder(householdId: string, reminderId: string) {
  const { error } = await requireClient().from("reminders").delete()
    .eq("household_id", householdId)
    .eq("id", reminderId);
  if (error) throw error;
}

export async function acknowledgeReminder(
  householdId: string,
  user: User,
  reminderId: string,
  occurrenceDate: string,
) {
  const { error } = await requireClient().from("reminder_acknowledgements").upsert({
    household_id: householdId,
    reminder_id: reminderId,
    occurrence_date: occurrenceDate,
    acknowledged_by: user.id,
  }, { onConflict: "reminder_id,occurrence_date", ignoreDuplicates: true });
  if (error) throw error;
}
