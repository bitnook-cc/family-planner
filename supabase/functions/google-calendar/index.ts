import { hashState, randomState } from "../_shared/crypto.ts";
import {
  activeAccessToken,
  connectionById,
  connectionByUser,
  ensureCalendarWatches,
  MirrorSetupError,
  mirrorHouseholdTasks,
  setTaskMirror,
} from "../_shared/calendarServer.ts";
import {
  CalendarApiError,
  createGoogleCalendar,
  GoogleTokenError,
  googleAuthorizationUrl,
  listGoogleCalendars,
} from "../_shared/google.ts";
import {
  appOriginForRequest,
  corsHeaders,
  isAllowedRequestOrigin,
  json,
} from "../_shared/http.ts";
import { adminClient, authenticatedUser } from "../_shared/supabase.ts";

import { handleSourceRequest } from "./sources.ts";
import type { SourceRequest } from "./sources.ts";

interface HouseholdRecord {
  household_id: string;
  households: { timezone: string } | { timezone: string }[];
}

interface CalendarRequest extends SourceRequest {
  householdId?: string;
  taskMirror?: boolean;
  colourByPerson?: boolean;
  inviteLinkedAdults?: boolean;
}

async function userHousehold(userId: string, householdId?: string) {
  if (!householdId) throw new Error("Household is required");
  const { data, error } = await adminClient()
    .from("household_members")
    .select("household_id, households(timezone)")
    .eq("user_id", userId)
    .eq("household_id", householdId)
    .in("role", ["owner", "adult"])
    .maybeSingle<HouseholdRecord>();
  if (error || !data) throw error ?? new Error("Adult household membership not found");
  const household = Array.isArray(data.households) ? data.households[0] : data.households;
  return { id: data.household_id, timezone: household?.timezone ?? "Australia/Sydney" };
}

const userConnection = connectionByUser;

function inBackground(task: () => Promise<unknown>) {
  const guarded = task().catch((error) =>
    console.error(error instanceof Error ? error.message : "Calendar background task failed"));
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil(promise: Promise<unknown>): void } }).EdgeRuntime;
  runtime?.waitUntil(guarded);
}

async function connectionContext(connection: Awaited<ReturnType<typeof connectionByUser>>) {
  if (!connection) return null;
  const accessToken = await activeAccessToken(connection);
  const calendars = await listGoogleCalendars(accessToken);
  return { connection, accessToken, calendars };
}

function normalizedCalendars(calendars: Awaited<ReturnType<typeof listGoogleCalendars>>) {
  return calendars.map((calendar) => ({
    id: calendar.id,
    summary: calendar.summary,
    accessRole: calendar.accessRole,
    backgroundColor: calendar.backgroundColor,
    primary: Boolean(calendar.primary),
  }));
}

async function saveDefaultCalendar(
  householdId: string,
  connectionId: string,
  userId: string,
  calendar: { id: string; summary: string; accessRole: string },
) {
  const { error } = await adminClient().rpc("set_household_default_calendar", {
    target_household: householdId, target_connection: connectionId, target_user: userId,
    target_calendar: calendar.id, calendar_summary: calendar.summary, calendar_role: calendar.accessRole,
  });
  if (error) throw error;
}

async function validProfileIds(householdId: string, values: unknown) {
  if (!Array.isArray(values) || values.some((value) => typeof value !== "string")) return null;
  const unique = [...new Set(values as string[])];
  if (!unique.length) return unique;
  const { data, error } = await adminClient()
    .from("profiles")
    .select("id")
    .eq("household_id", householdId)
    .in("id", unique);
  if (error) throw error;
  return data?.length === unique.length ? unique : null;
}

Deno.serve(async (request) => {
  if (!isAllowedRequestOrigin(request)) {
    return new Response("Forbidden", { status: 403, headers: { Vary: "Origin" } });
  }
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(request) });
  }
  if (request.method !== "POST") return json(request, { error: "Method not allowed" }, 405);

  const user = await authenticatedUser(request);
  if (!user) return json(request, { error: "Unauthorized" }, 401);
  const body = (await request.json().catch(() => null)) as CalendarRequest | null;

  try {
    const household = await userHousehold(user.id, body?.householdId);

    const handled = await handleSourceRequest(request, body ?? {}, household, user.id, {
      ownConnection: () => userConnection(user.id),
      token: async (id) => {
        const connection = await connectionById(id);
        if (!connection) throw new Error("Connection unavailable");
        const { data: member, error } = await adminClient().from("household_members")
          .select("user_id").eq("household_id", household.id).eq("user_id", connection.user_id)
          .in("role", ["owner", "adult"]).maybeSingle();
        if (error || !member) throw new Error("The calendar owner is no longer in this household.");
        return activeAccessToken(connection);
      },
      profiles: (values) => validProfileIds(household.id, values),
    });
    if (handled) {
      if (["list", "setSource"].includes(body?.action ?? "")) inBackground(() => ensureCalendarWatches(household.id));
      return handled;
    }

    if (body?.action === "mirrorTasks") {
      return json(request, await mirrorHouseholdTasks(household.id));
    }

    if (body?.action === "setOptions") {
      const flags: Record<string, boolean> = {};
      if (typeof body.colourByPerson === "boolean") flags.colour_events_by_person = body.colourByPerson;
      if (typeof body.inviteLinkedAdults === "boolean") flags.invite_linked_adults = body.inviteLinkedAdults;
      if (Object.keys(flags).length) {
        const { data, error } = await adminClient().from("household_calendar_settings")
          .update({ ...flags, updated_at: new Date().toISOString() })
          .eq("household_id", household.id).select("household_id");
        if (error) throw error;
        if (!data?.length) return json(request, { error: "Choose a household calendar first." }, 409);
      }
      if (typeof body.taskMirror === "boolean") {
        try {
          await setTaskMirror(household, body.taskMirror, await userConnection(user.id));
        } catch (error) {
          if (error instanceof MirrorSetupError) return json(request, { error: error.message }, 409);
          throw error;
        }
      }
      return json(request, { saved: true });
    }

    if (body?.action === "connect") {
      const state = randomState();
      const { error } = await adminClient().from("google_oauth_states").insert({
        state_hash: await hashState(state),
        user_id: user.id,
        household_id: household.id,
        return_origin: appOriginForRequest(request),
        expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
      });
      if (error) throw error;
      return json(request, { authorizationUrl: googleAuthorizationUrl(state, user.email ?? undefined) });
    }

    if (body?.action === "setDefault") {
      if (!body.calendarId) return json(request, { error: "Calendar is required" }, 400);
      const context = await connectionContext(await userConnection(user.id));
      if (!context) return json(request, { error: "Calendar is not connected" }, 409);
      const selected = context.calendars.find((calendar) => calendar.id === body.calendarId);
      if (!selected || !["writer", "owner"].includes(selected.accessRole)) {
        return json(request, { error: "Calendar is not writable" }, 400);
      }
      await saveDefaultCalendar(household.id, context.connection.id, user.id, selected);
      inBackground(() => ensureCalendarWatches(household.id));
      return json(request, {
        connected: true,
        canManageCalendars: true,
        email: context.connection.provider_email,
        calendars: normalizedCalendars(context.calendars),
        defaultCalendarId: selected.id,
      });
    }

    if (body?.action === "create") {
      const summary = body.summary?.trim();
      if (!summary || summary.length > 100) {
        return json(request, { error: "Calendar name must be between 1 and 100 characters" }, 400);
      }
      const context = await connectionContext(await userConnection(user.id));
      if (!context) return json(request, { error: "Calendar is not connected" }, 409);
      const created = await createGoogleCalendar(context.accessToken, summary, household.timezone);
      await saveDefaultCalendar(household.id, context.connection.id, user.id, { ...created, accessRole: "owner" });
      inBackground(() => ensureCalendarWatches(household.id));
      const calendars = [
        ...context.calendars,
        { id: created.id, summary: created.summary, accessRole: "owner" as const, primary: false },
      ];
      return json(request, {
        connected: true,
        canManageCalendars: true,
        email: context.connection.provider_email,
        calendars: normalizedCalendars(calendars),
        defaultCalendarId: created.id,
      });
    }

    return json(request, { error: "Unknown action" }, 400);
  } catch (error) {
    if (error instanceof CalendarApiError) return json(request, { error: error.status === 412 ? "This event changed in Google Calendar. Reload it before saving." : "Google Calendar could not complete this request." }, error.status);
    console.error(error instanceof Error ? error.message : "Calendar function failed");
    if (error instanceof GoogleTokenError && error.needsReconnect) {
      return json(request, {
        error: "Google Calendar access has expired. Open Settings and choose Reconnect.",
        reconnect: true,
      }, 409);
    }
    return json(request, { error: "Calendar service unavailable" }, 502);
  }
});
