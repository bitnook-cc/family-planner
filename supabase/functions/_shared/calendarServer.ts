/**
 * Server-side Google Calendar routines shared by the `google-calendar` and
 * `google-calendar-webhook` functions: token refresh, push channels, and the
 * task mirror into the household's "Homebase" calendar.
 */
import { decryptSecret, encryptSecret, hashState, randomState } from "./crypto.ts";
import {
  CalendarApiError,
  createGoogleCalendar,
  deleteGoogleCalendarEvent,
  listGoogleCalendarChanges,
  listGoogleCalendars,
  listTaggedGoogleCalendarEvents,
  putGoogleCalendarEvent,
  refreshGoogleAccessToken,
  stopGoogleChannel,
  watchGoogleCalendarEvents,
} from "./google.ts";
import { appUrl } from "./http.ts";
import { adminClient } from "./supabase.ts";
import {
  calendarSettingsUrl,
  localDate,
  MIRROR_TASK_PROPERTY,
  mirrorEventId,
  mirrorHash,
  mirroredTaskEvent,
} from "./taskMirror.ts";
import type { MirrorCompletion, MirrorEvent, MirrorTask } from "./taskMirror.ts";

export interface ConnectionRecord {
  id: string;
  user_id: string;
  provider_email: string;
  access_token_ciphertext: string;
  access_token_iv: string;
  refresh_token_ciphertext: string;
  refresh_token_iv: string;
  access_token_expires_at: string;
}

const CONNECTION_COLUMNS =
  "id, user_id, provider_email, access_token_ciphertext, access_token_iv, refresh_token_ciphertext, refresh_token_iv, access_token_expires_at";

export async function activeAccessToken(connection: ConnectionRecord) {
  const expiresAt = new Date(connection.access_token_expires_at).getTime();
  if (expiresAt > Date.now() + 60_000) {
    return decryptSecret(connection.access_token_ciphertext, connection.access_token_iv);
  }

  const refreshToken = await decryptSecret(
    connection.refresh_token_ciphertext,
    connection.refresh_token_iv,
  );
  const refreshed = await refreshGoogleAccessToken(refreshToken);
  const accessToken = await encryptSecret(refreshed.access_token);
  const { error } = await adminClient()
    .from("google_calendar_connections")
    .update({
      access_token_ciphertext: accessToken.ciphertext,
      access_token_iv: accessToken.iv,
      access_token_expires_at: new Date(Date.now() + refreshed.expires_in * 1000).toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", connection.id);
  if (error) throw error;
  return refreshed.access_token;
}

export async function connectionById(connectionId: string) {
  const { data, error } = await adminClient()
    .from("google_calendar_connections")
    .select(CONNECTION_COLUMNS)
    .eq("id", connectionId)
    .maybeSingle<ConnectionRecord>();
  if (error) throw error;
  return data;
}

export async function connectionByUser(userId: string) {
  const { data, error } = await adminClient()
    .from("google_calendar_connections")
    .select(CONNECTION_COLUMNS)
    .eq("user_id", userId)
    .maybeSingle<ConnectionRecord>();
  if (error) throw error;
  return data;
}

async function tokenForConnection(connectionId: string) {
  const connection = await connectionById(connectionId);
  if (!connection) throw new Error("Connection unavailable");
  return activeAccessToken(connection);
}

/* -------------------------------------------------------------------------
 * Household calendar options
 * ---------------------------------------------------------------------- */

export interface CalendarOptionsRecord {
  mirror_tasks: boolean;
  mirror_calendar_id: string | null;
  mirror_connection_id: string | null;
  colour_events_by_person: boolean;
  invite_linked_adults: boolean;
}

export async function calendarOptions(householdId: string) {
  const { data, error } = await adminClient()
    .from("household_calendar_settings")
    .select("mirror_tasks, mirror_calendar_id, mirror_connection_id, colour_events_by_person, invite_linked_adults")
    .eq("household_id", householdId)
    .maybeSingle<CalendarOptionsRecord>();
  if (error) throw error;
  return data;
}

/** The options as the browser sees them. */
export function publicCalendarOptions(options: CalendarOptionsRecord | null) {
  return {
    taskMirror: Boolean(options?.mirror_tasks && options.mirror_calendar_id),
    mirrorCalendarUrl: options?.mirror_tasks && options.mirror_calendar_id
      ? calendarSettingsUrl(options.mirror_calendar_id)
      : undefined,
    colourByPerson: Boolean(options?.colour_events_by_person),
    inviteLinkedAdults: Boolean(options?.invite_linked_adults),
  };
}

export const MIRROR_CALENDAR_NAME = "Homebase";

/**
 * Turns the task mirror on (creating or reusing the "Homebase" calendar in
 * the given adult's Google account) or off (removing mirrored events).
 */
export async function setTaskMirror(
  household: { id: string; timezone: string },
  enabled: boolean,
  connection: ConnectionRecord | null,
) {
  const admin = adminClient();
  const current = await calendarOptions(household.id);
  if (!current) throw new MirrorSetupError("Choose a household calendar first.");

  if (!enabled) {
    await clearMirroredEvents(household.id, current).catch((error) =>
      console.error(error instanceof Error ? error.message : "Mirror cleanup failed"));
    const { error } = await admin.from("household_calendar_settings")
      .update({ mirror_tasks: false, updated_at: new Date().toISOString() })
      .eq("household_id", household.id);
    if (error) throw error;
    return;
  }

  if (!connection) throw new MirrorSetupError("Connect your own Google account to create the Homebase calendar.");
  const token = await activeAccessToken(connection);
  let calendarId = current.mirror_connection_id === connection.id ? current.mirror_calendar_id : null;
  if (calendarId) {
    const calendars = await listGoogleCalendars(token);
    if (!calendars.some((calendar) => calendar.id === calendarId && calendar.accessRole === "owner")) calendarId = null;
  }
  if (!calendarId) {
    calendarId = (await createGoogleCalendar(token, MIRROR_CALENDAR_NAME, household.timezone)).id;
  }
  if (current.mirror_calendar_id && current.mirror_calendar_id !== calendarId) {
    await clearMirroredEvents(household.id, current).catch(() => undefined);
  }
  const { error } = await admin.from("household_calendar_settings").update({
    mirror_tasks: true,
    mirror_calendar_id: calendarId,
    mirror_connection_id: connection.id,
    updated_at: new Date().toISOString(),
  }).eq("household_id", household.id);
  if (error) throw error;
  await mirrorHouseholdTasks(household.id);
}

export class MirrorSetupError extends Error {}

async function clearMirroredEvents(householdId: string, options: CalendarOptionsRecord) {
  const admin = adminClient();
  if (options.mirror_calendar_id && options.mirror_connection_id) {
    const token = await tokenForConnection(options.mirror_connection_id);
    const tagged = await listTaggedGoogleCalendarEvents(token, options.mirror_calendar_id, MIRROR_TASK_PROPERTY);
    for (const eventId of tagged.keys()) {
      await deleteGoogleCalendarEvent(token, options.mirror_calendar_id, eventId);
    }
  }
  const { error } = await admin.from("task_calendar_mirrors").delete().eq("household_id", householdId);
  if (error) throw error;
}

/* -------------------------------------------------------------------------
 * Task mirror
 * ---------------------------------------------------------------------- */

const MAX_WRITES_PER_RUN = 150;

interface MirrorRow {
  task_id: string;
  calendar_id: string;
  google_event_id: string;
  synced_hash: string;
}

/**
 * Brings the household's Homebase calendar in line with its tasks. Idempotent:
 * unchanged tasks (same hash, event still present) cost no Google writes.
 */
export async function mirrorHouseholdTasks(householdId: string) {
  const admin = adminClient();
  const options = await calendarOptions(householdId);
  if (!options?.mirror_tasks || !options.mirror_calendar_id || !options.mirror_connection_id) {
    return { skipped: true, written: 0, deleted: 0 };
  }
  const calendarId = options.mirror_calendar_id;
  const token = await tokenForConnection(options.mirror_connection_id);

  const { data: household, error: householdError } = await admin.from("households")
    .select("timezone").eq("id", householdId).single<{ timezone: string }>();
  if (householdError) throw householdError;
  const timeZone = household.timezone || "Australia/Sydney";

  // `*` keeps this working while optional recurrence columns are rolled out.
  const { data: taskRows, error: taskError } = await admin.from("tasks").select("*")
    .eq("household_id", householdId).is("parent_task_id", null);
  if (taskError) throw taskError;
  const tasks = (taskRows ?? []) as MirrorTask[];
  const candidates = tasks.filter((task) => task.due_date || (task.recurrence && task.recurrence !== "none"));
  const candidateIds = candidates.map((task) => task.id);
  const completionIds = candidates
    .filter((task) => !task.recurrence || ["none", "after_completion"].includes(task.recurrence))
    .map((task) => task.id);

  const [assignments, profiles, completions, mirrors] = await Promise.all([
    candidateIds.length
      ? admin.from("task_profile_assignments").select("task_id, profile_id, created_at")
        .eq("household_id", householdId).in("task_id", candidateIds)
        .order("created_at", { ascending: true })
      : Promise.resolve({ data: [], error: null }),
    admin.from("profiles").select("id, name, colour").eq("household_id", householdId),
    completionIds.length
      ? admin.from("task_completions").select("task_id, occurrence_date, completed_at")
        .eq("household_id", householdId).in("task_id", completionIds)
      : Promise.resolve({ data: [], error: null }),
    admin.from("task_calendar_mirrors").select("task_id, calendar_id, google_event_id, synced_hash")
      .eq("household_id", householdId),
  ]);
  for (const result of [assignments, profiles, completions, mirrors]) if (result.error) throw result.error;

  const people = new Map((profiles.data ?? []).map((profile) => [profile.id as string, { name: profile.name as string, colour: profile.colour as string }]));
  const assigneesByTask = new Map<string, { name: string; colour: string }[]>();
  for (const assignment of (assignments.data ?? []) as { task_id: string; profile_id: string }[]) {
    const person = people.get(assignment.profile_id);
    if (!person) continue;
    assigneesByTask.set(assignment.task_id, [...(assigneesByTask.get(assignment.task_id) ?? []), person]);
  }
  const completionsByTask = new Map<string, MirrorCompletion[]>();
  for (const completion of (completions.data ?? []) as (MirrorCompletion & { task_id: string })[]) {
    completionsByTask.set(completion.task_id, [...(completionsByTask.get(completion.task_id) ?? []), completion]);
  }
  const rows = new Map(((mirrors.data ?? []) as MirrorRow[]).map((row) => [row.task_id, row]));

  const context = {
    timeZone,
    today: localDate(new Date(), timeZone),
    appUrl: appUrl.origin,
    colourByPerson: options.colour_events_by_person,
  };
  const desired = new Map<string, MirrorEvent>();
  for (const task of candidates) {
    const event = mirroredTaskEvent(task, {
      ...context,
      assignees: assigneesByTask.get(task.id) ?? [],
      completions: completionsByTask.get(task.id) ?? [],
    });
    if (event) desired.set(task.id, event);
  }

  const remote = await listTaggedGoogleCalendarEvents(token, calendarId, MIRROR_TASK_PROPERTY);
  let written = 0;
  let deleted = 0;

  for (const [taskId, event] of desired) {
    if (written >= MAX_WRITES_PER_RUN) break;
    const hash = await mirrorHash(calendarId, event);
    const row = rows.get(taskId);
    if (row && row.synced_hash === hash && row.calendar_id === calendarId && remote.has(row.google_event_id)) continue;
    const saved = await putGoogleCalendarEvent(token, calendarId, event);
    written += 1;
    const { error } = await admin.from("task_calendar_mirrors").upsert({
      task_id: taskId,
      household_id: householdId,
      calendar_id: calendarId,
      google_event_id: saved.id,
      etag: saved.etag ?? null,
      synced_hash: hash,
      updated_at: new Date().toISOString(),
    });
    if (error) throw error;
  }

  const wanted = new Set([...desired.keys()].map(mirrorEventId));
  for (const eventId of remote.keys()) {
    if (wanted.has(eventId)) continue;
    await deleteGoogleCalendarEvent(token, calendarId, eventId);
    deleted += 1;
  }
  const stale = [...rows.keys()].filter((taskId) => !desired.has(taskId));
  if (stale.length) {
    const { error } = await admin.from("task_calendar_mirrors").delete()
      .eq("household_id", householdId).in("task_id", stale);
    if (error) throw error;
  }
  return { skipped: false, written, deleted };
}

/* -------------------------------------------------------------------------
 * Push channels (events.watch)
 * ---------------------------------------------------------------------- */

const CHANNEL_TTL_SECONDS = 7 * 24 * 60 * 60;
const RENEW_BEFORE_MS = 2 * 24 * 60 * 60 * 1000;

interface ChannelRow {
  id: string;
  household_id: string;
  calendar_id: string;
  connection_id: string;
  resource_id: string | null;
  token_hash: string;
  sync_token: string | null;
  expires_at: string;
}

/** The public HTTPS address Google posts notifications to, or null locally. */
export function webhookAddress() {
  const configured = Deno.env.get("GOOGLE_CALENDAR_WEBHOOK_URL");
  if (configured) return configured.startsWith("https://") ? configured : null;
  const base = Deno.env.get("SUPABASE_URL");
  if (!base?.startsWith("https://")) return null;
  return `${base.replace(/\/$/, "")}/functions/v1/google-calendar-webhook`;
}

async function stopChannel(row: ChannelRow) {
  const admin = adminClient();
  if (row.resource_id) {
    try { await stopGoogleChannel(await tokenForConnection(row.connection_id), row.id, row.resource_id); }
    catch (error) { console.error(error instanceof Error ? error.message : "Channel stop failed"); }
  }
  const { error } = await admin.from("google_calendar_watch_channels").delete().eq("id", row.id);
  if (error) throw error;
}

/**
 * Keeps one live push channel per selected source calendar: creates missing
 * ones, renews those close to expiry, and stops channels for removed sources.
 */
export async function ensureCalendarWatches(householdId: string) {
  const address = webhookAddress();
  if (!address) return { created: 0, stopped: 0 };
  const admin = adminClient();
  const [{ data: sources, error: sourceError }, { data: channels, error: channelError }] = await Promise.all([
    admin.from("household_calendar_sources").select("calendar_id, connection_id").eq("household_id", householdId),
    admin.from("google_calendar_watch_channels").select("*").eq("household_id", householdId),
  ]);
  if (sourceError) throw sourceError;
  if (channelError) throw channelError;
  const rows = (channels ?? []) as ChannelRow[];
  let created = 0;
  let stopped = 0;

  for (const source of (sources ?? []) as { calendar_id: string; connection_id: string }[]) {
    const matching = rows
      .filter((row) => row.calendar_id === source.calendar_id && row.connection_id === source.connection_id && row.resource_id)
      .sort((a, b) => b.expires_at.localeCompare(a.expires_at) || a.id.localeCompare(b.id));
    const freshest = matching[0];
    let keep = freshest && new Date(freshest.expires_at).getTime() - Date.now() > RENEW_BEFORE_MS ? freshest : null;

    if (!keep) {
      const token = await tokenForConnection(source.connection_id);
      const channelToken = randomState();
      const id = crypto.randomUUID();
      const row: ChannelRow = {
        id,
        household_id: householdId,
        calendar_id: source.calendar_id,
        connection_id: source.connection_id,
        resource_id: null,
        token_hash: await hashState(channelToken),
        sync_token: freshest?.sync_token ?? null,
        expires_at: new Date(Date.now() + CHANNEL_TTL_SECONDS * 1000).toISOString(),
      };
      const { error: insertError } = await admin.from("google_calendar_watch_channels").insert(row);
      if (insertError) throw insertError;
      try {
        if (!row.sync_token) {
          row.sync_token = (await listGoogleCalendarChanges(token, source.calendar_id)).nextSyncToken;
        }
        const watched = await watchGoogleCalendarEvents(token, source.calendar_id, {
          id, address, token: channelToken, ttlSeconds: CHANNEL_TTL_SECONDS,
        });
        row.resource_id = watched.resourceId;
        row.expires_at = watched.expiresAt.toISOString();
        const { error } = await admin.from("google_calendar_watch_channels")
          .update({ resource_id: row.resource_id, expires_at: row.expires_at, sync_token: row.sync_token })
          .eq("id", id);
        if (error) throw error;
        keep = row;
        created += 1;
      } catch (error) {
        await admin.from("google_calendar_watch_channels").delete().eq("id", id);
        console.error(error instanceof Error ? error.message : "Calendar watch failed");
        continue;
      }
    }

    for (const row of rows) {
      if (row.calendar_id !== source.calendar_id || row.id === keep.id) continue;
      await stopChannel(row);
      stopped += 1;
    }
  }

  const selected = new Set(((sources ?? []) as { calendar_id: string; connection_id: string }[])
    .map((source) => `${source.calendar_id}\n${source.connection_id}`));
  for (const row of rows) {
    if (selected.has(`${row.calendar_id}\n${row.connection_id}`)) continue;
    if (!(sources ?? []).some((source) => source.calendar_id === row.calendar_id)) {
      await stopChannel(row);
      stopped += 1;
    }
  }
  return { created, stopped };
}

/** Tells every open Homebase client of the household to sync now. */
export async function signalCalendarChange(householdId: string) {
  const { error } = await adminClient().from("calendar_sync_signals")
    .upsert({ household_id: householdId, changed_at: new Date().toISOString() });
  if (error) throw error;
}

export type WatchNotificationResult = "ignored" | "unchanged" | "changed" | "forbidden" | "unknown";

/** Handles one Google push notification for a stored channel. */
export async function handleWatchNotification(headers: Headers): Promise<WatchNotificationResult> {
  const channelId = headers.get("x-goog-channel-id") ?? "";
  const channelToken = headers.get("x-goog-channel-token") ?? "";
  const resourceId = headers.get("x-goog-resource-id");
  const state = headers.get("x-goog-resource-state");
  if (!/^[0-9a-f-]{36}$/i.test(channelId)) return "unknown";

  const admin = adminClient();
  const { data, error } = await admin.from("google_calendar_watch_channels").select("*")
    .eq("id", channelId).maybeSingle<ChannelRow>();
  if (error) throw error;
  if (!data) return "unknown";
  if (!channelToken || data.token_hash !== await hashState(channelToken)) return "forbidden";
  if (data.resource_id && resourceId && data.resource_id !== resourceId) return "forbidden";
  if (state === "sync") return "ignored";

  const token = await tokenForConnection(data.connection_id);
  let result: { changed: boolean; nextSyncToken: string | null };
  try {
    result = await listGoogleCalendarChanges(token, data.calendar_id, data.sync_token);
  } catch (caught) {
    if (!(caught instanceof CalendarApiError) || caught.status !== 410) throw caught;
    result = { ...(await listGoogleCalendarChanges(token, data.calendar_id)), changed: true };
  }
  if (result.nextSyncToken) {
    const { error: updateError } = await admin.from("google_calendar_watch_channels")
      .update({ sync_token: result.nextSyncToken })
      .eq("household_id", data.household_id).eq("calendar_id", data.calendar_id);
    if (updateError) throw updateError;
  }
  if (!result.changed) return "unchanged";
  await signalCalendarChange(data.household_id);
  return "changed";
}

/** Cron entry point: renew channels and refresh task mirrors for every household. */
export async function maintainCalendars() {
  const admin = adminClient();
  const [{ data: sources, error: sourceError }, { data: mirrors, error: mirrorError }, { data: channels, error: channelError }] = await Promise.all([
    admin.from("household_calendar_sources").select("household_id"),
    admin.from("household_calendar_settings").select("household_id").eq("mirror_tasks", true),
    admin.from("google_calendar_watch_channels").select("household_id"),
  ]);
  if (sourceError) throw sourceError;
  if (mirrorError) throw mirrorError;
  if (channelError) throw channelError;
  const totals = { households: 0, channelsCreated: 0, channelsStopped: 0, eventsWritten: 0, eventsDeleted: 0, failures: 0 };
  const watchHouseholds = new Set([...(sources ?? []), ...(channels ?? [])].map((row) => row.household_id as string));
  const mirrorHouseholds = new Set((mirrors ?? []).map((row) => row.household_id as string));
  for (const householdId of new Set([...watchHouseholds, ...mirrorHouseholds])) {
    totals.households += 1;
    try {
      if (watchHouseholds.has(householdId)) {
        const watched = await ensureCalendarWatches(householdId);
        totals.channelsCreated += watched.created;
        totals.channelsStopped += watched.stopped;
      }
      if (mirrorHouseholds.has(householdId)) {
        const mirrored = await mirrorHouseholdTasks(householdId);
        totals.eventsWritten += mirrored.written;
        totals.eventsDeleted += mirrored.deleted;
      }
    } catch (error) {
      totals.failures += 1;
      console.error(error instanceof Error ? error.message : "Calendar maintenance failed");
    }
  }
  return totals;
}
