import { decryptSecret, encryptSecret, hashState, randomState } from "../_shared/crypto.ts";
import {
  createGoogleCalendar,
  googleAuthorizationUrl,
  listGoogleCalendars,
  listGoogleCalendarEvents,
  refreshGoogleAccessToken,
} from "../_shared/google.ts";
import { corsHeaders, json } from "../_shared/http.ts";
import { adminClient, authenticatedUser } from "../_shared/supabase.ts";

interface ConnectionRecord {
  id: string;
  provider_email: string;
  access_token_ciphertext: string;
  access_token_iv: string;
  refresh_token_ciphertext: string;
  refresh_token_iv: string;
  access_token_expires_at: string;
}

interface HouseholdRecord {
  household_id: string;
  households: { timezone: string } | { timezone: string }[];
}

interface CalendarRequest {
  action?: "connect" | "list" | "setDefault" | "create" | "events";
  calendarId?: string;
  summary?: string;
  timeMin?: string;
  timeMax?: string;
}

async function activeAccessToken(connection: ConnectionRecord) {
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

async function userHousehold(userId: string) {
  const { data, error } = await adminClient()
    .from("household_members")
    .select("household_id, households(timezone)")
    .eq("user_id", userId)
    .in("role", ["owner", "adult"])
    .order("created_at")
    .limit(1)
    .maybeSingle<HouseholdRecord>();
  if (error || !data) throw error ?? new Error("Adult household membership not found");
  const household = Array.isArray(data.households) ? data.households[0] : data.households;
  return { id: data.household_id, timezone: household?.timezone ?? "Australia/Sydney" };
}

async function connectionContext(userId: string) {
  const { data, error } = await adminClient()
    .from("google_calendar_connections")
    .select(
      "id, provider_email, access_token_ciphertext, access_token_iv, refresh_token_ciphertext, refresh_token_iv, access_token_expires_at",
    )
    .eq("user_id", userId)
    .maybeSingle<ConnectionRecord>();
  if (error) throw error;
  if (!data) return null;
  const accessToken = await activeAccessToken(data);
  const calendars = await listGoogleCalendars(accessToken);
  return { connection: data, accessToken, calendars };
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

async function defaultCalendarId(householdId: string) {
  const { data, error } = await adminClient()
    .from("household_calendar_settings")
    .select("default_calendar_id")
    .eq("household_id", householdId)
    .maybeSingle<{ default_calendar_id: string }>();
  if (error) throw error;
  return data?.default_calendar_id;
}

async function saveDefaultCalendar(
  householdId: string,
  connectionId: string,
  userId: string,
  calendarId: string,
) {
  const { error } = await adminClient().from("household_calendar_settings").upsert(
    {
      household_id: householdId,
      connection_id: connectionId,
      default_calendar_id: calendarId,
      configured_by: userId,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "household_id" },
  );
  if (error) throw error;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(request) });
  }
  if (request.method !== "POST") return json(request, { error: "Method not allowed" }, 405);

  const user = await authenticatedUser(request);
  if (!user) return json(request, { error: "Unauthorized" }, 401);

  const body = (await request.json().catch(() => null)) as CalendarRequest | null;

  try {
    if (body?.action === "connect") {
      const state = randomState();
      const { error } = await adminClient().from("google_oauth_states").insert({
        state_hash: await hashState(state),
        user_id: user.id,
        expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
      });
      if (error) throw error;
      return json(request, { authorizationUrl: googleAuthorizationUrl(state) });
    }

    if (body?.action === "list") {
      const context = await connectionContext(user.id);
      if (!context) return json(request, { connected: false, calendars: [] });
      const household = await userHousehold(user.id);
      return json(request, {
        connected: true,
        email: context.connection.provider_email,
        calendars: normalizedCalendars(context.calendars),
        defaultCalendarId: await defaultCalendarId(household.id),
      });
    }

    if (body?.action === "setDefault") {
      if (!body.calendarId) return json(request, { error: "Calendar is required" }, 400);
      const context = await connectionContext(user.id);
      if (!context) return json(request, { error: "Calendar is not connected" }, 409);
      const selected = context.calendars.find((calendar) => calendar.id === body.calendarId);
      if (!selected || !["writer", "owner"].includes(selected.accessRole)) {
        return json(request, { error: "Calendar is not writable" }, 400);
      }
      const household = await userHousehold(user.id);
      await saveDefaultCalendar(household.id, context.connection.id, user.id, selected.id);
      return json(request, {
        connected: true,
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
      const context = await connectionContext(user.id);
      if (!context) return json(request, { error: "Calendar is not connected" }, 409);
      const household = await userHousehold(user.id);
      const created = await createGoogleCalendar(context.accessToken, summary, household.timezone);
      await saveDefaultCalendar(household.id, context.connection.id, user.id, created.id);
      const calendars = [
        ...context.calendars,
        { id: created.id, summary: created.summary, accessRole: "owner" as const, primary: false },
      ];
      return json(request, {
        connected: true,
        email: context.connection.provider_email,
        calendars: normalizedCalendars(calendars),
        defaultCalendarId: created.id,
      });
    }

    if (body?.action === "events") {
      const timeMin = body.timeMin ? new Date(body.timeMin) : null;
      const timeMax = body.timeMax ? new Date(body.timeMax) : null;
      if (
        !timeMin ||
        !timeMax ||
        Number.isNaN(timeMin.getTime()) ||
        Number.isNaN(timeMax.getTime()) ||
        timeMax <= timeMin ||
        timeMax.getTime() - timeMin.getTime() > 93 * 24 * 60 * 60 * 1000
      ) {
        return json(request, { error: "A valid event range of 93 days or less is required" }, 400);
      }

      const context = await connectionContext(user.id);
      if (!context) return json(request, { error: "Calendar is not connected" }, 409);
      const household = await userHousehold(user.id);
      const calendarId = await defaultCalendarId(household.id);
      if (!calendarId) return json(request, { error: "Household calendar is not configured" }, 409);
      const selected = context.calendars.find((calendar) => calendar.id === calendarId);
      if (!selected || !["reader", "writer", "owner"].includes(selected.accessRole)) {
        return json(request, { error: "Household calendar is not readable" }, 409);
      }

      return json(request, {
        calendarId,
        timeZone: household.timezone,
        events: await listGoogleCalendarEvents(
          context.accessToken,
          calendarId,
          timeMin.toISOString(),
          timeMax.toISOString(),
          household.timezone,
        ),
      });
    }

    return json(request, { error: "Unknown action" }, 400);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Calendar function failed");
    return json(request, { error: "Calendar service unavailable" }, 502);
  }
});
