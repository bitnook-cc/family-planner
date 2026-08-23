import { decryptSecret, encryptSecret, hashState, randomState } from "../_shared/crypto.ts";
import {
  createGoogleCalendar,
  googleAuthorizationUrl,
  insertGoogleCalendarEvent,
  listGoogleCalendars,
  listGoogleCalendarEvents,
  refreshGoogleAccessToken,
} from "../_shared/google.ts";
import {
  appOriginForRequest,
  corsHeaders,
  isAllowedRequestOrigin,
  json,
} from "../_shared/http.ts";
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
  action?: "connect" | "disconnect" | "list" | "setDefault" | "create" | "events" | "createEvent" | "setEventColour";
  householdId?: string;
  calendarId?: string;
  summary?: string;
  location?: string;
  profileIds?: unknown;
  allDay?: boolean;
  start?: string;
  end?: string;
  timeMin?: string;
  timeMax?: string;
  eventId?: string;
  colour?: string | null;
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

async function connectionById(connectionId: string) {
  const { data, error } = await adminClient()
    .from("google_calendar_connections")
    .select(
      "id, provider_email, access_token_ciphertext, access_token_iv, refresh_token_ciphertext, refresh_token_iv, access_token_expires_at",
    )
    .eq("id", connectionId)
    .maybeSingle<ConnectionRecord>();
  if (error) throw error;
  return data;
}

async function userConnection(userId: string) {
  const { data, error } = await adminClient()
    .from("google_calendar_connections")
    .select(
      "id, provider_email, access_token_ciphertext, access_token_iv, refresh_token_ciphertext, refresh_token_iv, access_token_expires_at",
    )
    .eq("user_id", userId)
    .maybeSingle<ConnectionRecord>();
  if (error) throw error;
  return data;
}

async function connectionContext(connection: ConnectionRecord | null) {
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

async function householdSettings(householdId: string) {
  const { data, error } = await adminClient()
    .from("household_calendar_settings")
    .select("connection_id, default_calendar_id")
    .eq("household_id", householdId)
    .maybeSingle<{ connection_id: string; default_calendar_id: string }>();
  if (error) throw error;
  return data;
}

async function householdCalendarContext(userId: string, householdId?: string) {
  const household = await userHousehold(userId, householdId);
  const settings = await householdSettings(household.id);
  if (!settings) return null;
  const connection = await connectionById(settings.connection_id);
  if (!connection) return null;
  return {
    household,
    settings,
    connection,
    accessToken: await activeAccessToken(connection),
  };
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
      return json(request, { authorizationUrl: googleAuthorizationUrl(state) });
    }

    if (body?.action === "disconnect") {
      const admin = adminClient();
      const { error: settingsError } = await admin
        .from("household_calendar_settings")
        .delete()
        .eq("household_id", household.id);
      if (settingsError) throw settingsError;

      const { error: connectionError } = await admin
        .from("google_calendar_connections")
        .delete()
        .eq("user_id", user.id);
      if (connectionError) throw connectionError;

      const { error: stateError } = await admin
        .from("google_oauth_states")
        .delete()
        .eq("user_id", user.id);
      if (stateError) throw stateError;

      return json(request, { connected: false, calendars: [] });
    }

    if (body?.action === "list") {
      const settings = await householdSettings(household.id);
      const personalConnection = await userConnection(user.id);
      const connection = personalConnection ?? (settings
        ? await connectionById(settings.connection_id)
        : null);
      const context = await connectionContext(connection);
      if (!context) return json(request, { connected: false, calendars: [] });
      return json(request, {
        connected: true,
        canManageCalendars: Boolean(personalConnection),
        email: context.connection.provider_email,
        calendars: normalizedCalendars(context.calendars),
        defaultCalendarId: settings?.default_calendar_id,
      });
    }

    if (body?.action === "setDefault") {
      if (!body.calendarId) return json(request, { error: "Calendar is required" }, 400);
      const context = await connectionContext(await userConnection(user.id));
      if (!context) return json(request, { error: "Calendar is not connected" }, 409);
      const selected = context.calendars.find((calendar) => calendar.id === body.calendarId);
      if (!selected || !["writer", "owner"].includes(selected.accessRole)) {
        return json(request, { error: "Calendar is not writable" }, 400);
      }
      await saveDefaultCalendar(household.id, context.connection.id, user.id, selected.id);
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
      await saveDefaultCalendar(household.id, context.connection.id, user.id, created.id);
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
      const context = await householdCalendarContext(user.id, household.id);
      if (!context) return json(request, { error: "Household calendar is not configured" }, 409);
      const events = await listGoogleCalendarEvents(
        context.accessToken,
        context.settings.default_calendar_id,
        timeMin.toISOString(),
        timeMax.toISOString(),
        context.household.timezone,
      );
      let overrides: { event_id: string; colour: string }[] = [];
      if (events.length) {
        const result = await adminClient()
          .from("event_colour_overrides")
          .select("event_id, colour")
          .eq("household_id", household.id)
          .eq("calendar_id", context.settings.default_calendar_id)
          .in("event_id", events.map((event) => event.id));
        if (result.error) throw result.error;
        overrides = result.data ?? [];
      }
      const colours = new Map(overrides.map((override) => [override.event_id, override.colour]));
      return json(request, {
        calendarId: context.settings.default_calendar_id,
        timeZone: context.household.timezone,
        events: events.map((event) => ({ ...event, localColour: colours.get(event.id) })),
      });
    }

    if (body?.action === "createEvent") {
      const summary = body.summary?.trim();
      const location = body.location?.trim();
      const start = body.start?.trim();
      const end = body.end?.trim();
      const profileIds = await validProfileIds(household.id, body.profileIds);
      if (!summary || summary.length > 200 || !start || !end || profileIds === null) {
        return json(request, { error: "Event details are invalid" }, 400);
      }

      const allDay = body.allDay === true;
      const datePattern = /^\d{4}-\d{2}-\d{2}$/;
      if (
        (allDay && (!datePattern.test(start) || !datePattern.test(end) || end <= start)) ||
        (!allDay &&
          (Number.isNaN(new Date(start).getTime()) ||
            Number.isNaN(new Date(end).getTime()) ||
            new Date(end) <= new Date(start)))
      ) {
        return json(request, { error: "Event dates are invalid" }, 400);
      }

      const context = await householdCalendarContext(user.id, household.id);
      if (!context) return json(request, { error: "Household calendar is not configured" }, 409);
      const event = await insertGoogleCalendarEvent(
        context.accessToken,
        context.settings.default_calendar_id,
        {
          summary,
          ...(location ? { location } : {}),
          start: allDay
            ? { date: start }
            : { dateTime: start, timeZone: context.household.timezone },
          end: allDay
            ? { date: end }
            : { dateTime: end, timeZone: context.household.timezone },
          extendedProperties: {
            shared: { familyPlannerProfileIds: JSON.stringify(profileIds) },
          },
        },
      );
      return json(request, { event });
    }

    if (body?.action === "setEventColour") {
      const eventId = body.eventId?.trim();
      const colour = body.colour?.trim() || null;
      if (!eventId || (colour && !/^#[0-9a-fA-F]{6}$/.test(colour))) {
        return json(request, { error: "Event colour is invalid" }, 400);
      }
      const context = await householdCalendarContext(user.id, household.id);
      if (!context) return json(request, { error: "Household calendar is not configured" }, 409);
      const query = adminClient().from("event_colour_overrides");
      if (colour) {
        const { error } = await query.upsert(
          {
            household_id: household.id,
            calendar_id: context.settings.default_calendar_id,
            event_id: eventId,
            colour,
            updated_by: user.id,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "household_id,calendar_id,event_id" },
        );
        if (error) throw error;
      } else {
        const { error } = await query.delete()
          .eq("household_id", household.id)
          .eq("calendar_id", context.settings.default_calendar_id)
          .eq("event_id", eventId);
        if (error) throw error;
      }
      return json(request, { saved: true });
    }

    return json(request, { error: "Unknown action" }, 400);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Calendar function failed");
    return json(request, { error: "Calendar service unavailable" }, 502);
  }
});
