import { adminClient } from "../_shared/supabase.ts";
import { CalendarApiError, getGoogleCalendarEvent, insertGoogleCalendarEvent, listGoogleCalendarEvents, listGoogleCalendars, mutateGoogleCalendarEvent } from "../_shared/google.ts";
import type { GoogleCalendarEventInput } from "../_shared/google.ts";
import { calendarOptions, publicCalendarOptions } from "../_shared/calendarServer.ts";
import { mergeHouseholdAttendees, nearestGoogleEventColour } from "../_shared/googleColours.ts";
import { json } from "../_shared/http.ts";

interface Source { household_id: string; calendar_id: string; connection_id: string; summary: string; access_role: string; profile_ids: string[]; updated_at: string }
interface Services {
  ownConnection: () => Promise<{ id: string; provider_email: string } | null>;
  token: (id: string) => Promise<string>;
  profiles: (values: unknown) => Promise<string[] | null>;
}
export interface SourceRequest {
  action?: string; calendarId?: string; eventId?: string; profileIds?: unknown; selected?: boolean;
  timeMin?: string; timeMax?: string; summary?: string; location?: string; description?: string;
  start?: string; end?: string; allDay?: boolean; recurrence?: string[]; etag?: string;
  operationId?: string; scope?: "instance" | "series"; colour?: string | null;
}
async function sources(householdId: string) {
  const { data, error } = await adminClient().from("household_calendar_sources").select("*").eq("household_id", householdId).order("calendar_id");
  if (error) throw error;
  return (data ?? []) as Source[];
}
export async function sourceStatus(householdId: string, services: Services) {
  const selected = await sources(householdId);
  const own = await services.ownConnection();
  const { data: settings, error } = await adminClient().from("household_calendar_settings").select("default_calendar_id").eq("household_id", householdId).maybeSingle();
  if (error) throw error;
  const optionRecord = await calendarOptions(householdId);
  const options = publicCalendarOptions(optionRecord);
  let calendars: Awaited<ReturnType<typeof listGoogleCalendars>> = [];
  let connectionError: string | undefined;
  if (own) {
    try { calendars = await listGoogleCalendars(await services.token(own.id)); }
    catch { connectionError = "Your Google connection needs attention. Reconnect or remove it."; }
  }
  // The "Homebase" task calendar is output only: never offer it as a source.
  if (optionRecord?.mirror_calendar_id) calendars = calendars.filter((calendar) => calendar.id !== optionRecord.mirror_calendar_id);
  return { connected: Boolean(selected.length || own), canManageCalendars: Boolean(own), email: own?.provider_email,
    calendars, connectionError, defaultCalendarId: settings?.default_calendar_id, options,
    replicaKey: JSON.stringify([settings?.default_calendar_id, selected.map((s) => [s.calendar_id, s.connection_id, s.updated_at])]),
    sources: selected.map((s) => ({ id: s.calendar_id, summary: s.summary, accessRole: s.access_role, profileIds: s.profile_ids, ownedConnection: s.connection_id === own?.id })),
  };
}

export async function handleSourceRequest(request: Request, body: SourceRequest, household: { id: string; timezone: string }, userId: string, services: Services): Promise<Response | null> {
  const admin = adminClient();
  const status = () => sourceStatus(household.id, services);
  if (body.action === "list") return json(request, await status());
  if (body.action === "disconnect") {
    const own = await services.ownConnection();
    if (own) {
      const { error } = await admin.from("google_calendar_connections").delete().eq("id", own.id).eq("user_id", userId);
      if (error) throw error;
    }
    return json(request, await status());
  }
  if (body.action === "setSource") {
    if (!body.calendarId) return json(request, { error: "Choose a calendar." }, 400);
    const existing = (await sources(household.id)).find((s) => s.calendar_id === body.calendarId);
    if (body.selected === false) {
      if ((await status()).defaultCalendarId === body.calendarId) return json(request, { error: "Choose another default calendar before removing this source." }, 409);
      const { error } = await admin.from("household_calendar_sources").delete().eq("household_id", household.id).eq("calendar_id", body.calendarId);
      if (error) throw error;
    } else {
      const ids = await services.profiles(body.profileIds ?? []);
      if (!ids) return json(request, { error: "Choose profiles in this household." }, 400);
      let source = existing;
      if (!source) {
        const own = await services.ownConnection();
        if (!own) return json(request, { error: "Connect your Google account first." }, 409);
        const calendar = (await listGoogleCalendars(await services.token(own.id))).find((c) => c.id === body.calendarId && ["reader", "writer", "owner"].includes(c.accessRole));
        if (!calendar) return json(request, { error: "This calendar cannot be read." }, 403);
        source = { household_id: household.id, calendar_id: calendar.id, connection_id: own.id, summary: calendar.summary, access_role: calendar.accessRole, profile_ids: ids, updated_at: "" };
      }
      const { error } = await admin.from("household_calendar_sources").upsert({ ...source, profile_ids: ids, updated_at: new Date().toISOString() });
      if (error) throw error;
    }
    return json(request, await status());
  }
  if (!["events", "createEvent", "updateEvent", "deleteEvent", "getEvent", "setEventColour"].includes(body.action ?? "")) return null;
  const selectedSources = await sources(household.id);
  const settings = await status();
  const selected = selectedSources.find((s) => s.calendar_id === (body.calendarId ?? settings.defaultCalendarId));
  if (body.action === "events") {
    const min = new Date(body.timeMin ?? ""), max = new Date(body.timeMax ?? "");
    if (!Number.isFinite(min.getTime()) || !Number.isFinite(max.getTime()) || max <= min || max.getTime() - min.getTime() > 93 * 86400000) return json(request, { error: "Choose a valid range of up to 93 days." }, 400);
    const { data: members, error: memberError } = await admin.from("profiles").select("id, linked_user_id").eq("household_id", household.id);
    if (memberError) throw memberError;
    const identities = await Promise.all((members ?? []).filter((m) => m.linked_user_id).map(async (m) => ({ id: m.id, email: (await admin.auth.admin.getUserById(m.linked_user_id)).data.user?.email?.toLowerCase() })));
    const batches = await Promise.all(selectedSources.map(async (source) => {
      const token = await services.token(source.connection_id);
      const events = await listGoogleCalendarEvents(token, source.calendar_id, min.toISOString(), max.toISOString(), household.timezone);
      const { data: overrides, error } = await admin.from("event_colour_overrides").select("event_id, colour").eq("household_id", household.id).eq("calendar_id", source.calendar_id).order("checked_at", { ascending: true, nullsFirst: true });
      if (error) throw error;
      const colours = new Map((overrides ?? []).map((o) => [o.event_id, o.colour]));
      // An event outside this range may have moved. Confirm deletion with Google.
      for (const override of (overrides ?? []).filter((o) => !events.some((e) => e.id === o.event_id)).slice(0, 20)) {
        let deleted = false;
        try { deleted = (await getGoogleCalendarEvent(token, source.calendar_id, override.event_id)).status === "cancelled"; }
        catch (error) { if (error instanceof CalendarApiError && [404, 410].includes(error.status)) deleted = true; }
        const query = admin.from("event_colour_overrides");
        const result = deleted ? await query.delete().eq("household_id", household.id).eq("calendar_id", source.calendar_id).eq("event_id", override.event_id)
          : await query.update({ checked_at: new Date().toISOString() }).eq("household_id", household.id).eq("calendar_id", source.calendar_id).eq("event_id", override.event_id);
        if (result.error) throw result.error;
      }
      return events.map((event) => ({ ...event, calendarId: source.calendar_id, calendarSummary: source.summary, accessRole: source.access_role,
        mappedProfileIds: [...new Set([...source.profile_ids, ...identities.filter((p) => p.email && event.attendees?.some((a) => a.email?.toLowerCase() === p.email && a.responseStatus !== "declined")).map((p) => p.id)])], localColour: colours.get(event.id),
      }));
    }));
    return json(request, { calendarId: settings.replicaKey, timeZone: household.timezone, events: batches.flat() });
  }
  if (!selected) return json(request, { error: "Select this calendar in Settings first." }, 409);
  const token = await services.token(selected.connection_id);
  if (body.action === "setEventColour") {
    if (!body.eventId || (body.colour && !/^#[\da-f]{6}$/i.test(body.colour))) return json(request, { error: "Invalid event colour." }, 400);
    await getGoogleCalendarEvent(token, selected.calendar_id, body.eventId);
    const query = admin.from("event_colour_overrides");
    const result = body.colour ? await query.upsert({ household_id: household.id, calendar_id: selected.calendar_id, event_id: body.eventId, colour: body.colour, updated_by: userId, updated_at: new Date().toISOString() })
      : await query.delete().eq("household_id", household.id).eq("calendar_id", selected.calendar_id).eq("event_id", body.eventId);
    if (result.error) throw result.error;
    return json(request, { saved: true });
  }
  let current = body.eventId ? await getGoogleCalendarEvent(token, selected.calendar_id, body.eventId) : null;
  if (body.scope === "series" && current?.recurringEventId) current = await getGoogleCalendarEvent(token, selected.calendar_id, current.recurringEventId);
  if (body.action === "getEvent") return json(request, { event: current });
  const actual = (await listGoogleCalendars(token)).find((c) => c.id === selected.calendar_id);
  if (!actual || !["writer", "owner"].includes(actual.accessRole)) return json(request, { error: "This calendar is read-only." }, 403);
  if (body.action === "deleteEvent") {
    if (!current || !body.etag) return json(request, { error: "Reload the event before deleting." }, 400);
    await mutateGoogleCalendarEvent(token, selected.calendar_id, current.id, body.etag);
    return json(request, { deleted: true });
  }
  const ids = await services.profiles(body.profileIds);
  if (!body.summary?.trim() || body.summary.length > 200 || !body.start || !body.end || !ids || new Date(body.end) <= new Date(body.start) || !Number.isFinite(Date.parse(body.start)) || !Number.isFinite(Date.parse(body.end))) return json(request, { error: "Check the event title, dates, and profiles." }, 400);
  if (body.allDay && (!/^\d{4}-\d{2}-\d{2}$/.test(body.start) || !/^\d{4}-\d{2}-\d{2}$/.test(body.end))) return json(request, { error: "Use valid all-day dates." }, 400);
  if (body.recurrence && (!Array.isArray(body.recurrence) || body.recurrence.length > 1 || body.recurrence.some((r) => !/^RRULE:FREQ=(DAILY|WEEKLY|MONTHLY)(;BYDAY=MO,TU,WE,TH,FR)?$/.test(r)))) return json(request, { error: "Unsupported recurrence. Edit complex rules in Google Calendar." }, 400);
  const eventTimezone = current?.start.timeZone ?? household.timezone;
  const patch: GoogleCalendarEventInput = { summary: body.summary.trim(), location: body.location ?? "", description: body.description ?? "",
    start: body.allDay ? { date: body.start, dateTime: null, timeZone: null } : { date: null, dateTime: body.start, timeZone: eventTimezone },
    end: body.allDay ? { date: body.end, dateTime: null, timeZone: null } : { date: null, dateTime: body.end, timeZone: eventTimezone },
    extendedProperties: { shared: { ...current?.extendedProperties?.shared, familyPlannerProfileIds: JSON.stringify(ids) } }, ...(body.recurrence ? { recurrence: body.recurrence } : {}),
  };
  const inviting = await applyPersonOptions(patch, household.id, ids, current?.attendees, selected.connection_id);
  const sendUpdates = inviting ? "none" : undefined;
  if (body.action === "updateEvent") {
    if (!current || !body.etag) return json(request, { error: "Reload the event before saving." }, 400);
    return json(request, { event: await mutateGoogleCalendarEvent(token, selected.calendar_id, current.id, body.etag, patch, sendUpdates) });
  }
  if (!body.operationId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.operationId)) return json(request, { error: "A save identifier is required." }, 400);
  return json(request, { event: await insertGoogleCalendarEvent(token, selected.calendar_id, { ...patch, id: body.operationId.replaceAll("-", "").toLowerCase() }, sendUpdates) });
}

/**
 * Opt-in household options for events written from Homebase: colour the event
 * like the first assigned person, and invite assigned adults with a linked
 * Google account. Returns whether attendees are managed (so no emails go out).
 */
async function applyPersonOptions(
  patch: GoogleCalendarEventInput,
  householdId: string,
  profileIds: string[],
  currentAttendees: GoogleCalendarEventInput["attendees"],
  connectionId: string,
) {
  const options = await calendarOptions(householdId);
  if (!options?.colour_events_by_person && !options?.invite_linked_adults) return false;
  const admin = adminClient();
  const { data: profiles, error } = await admin.from("profiles").select("id, colour, linked_user_id").eq("household_id", householdId);
  if (error) throw error;
  const byId = new Map((profiles ?? []).map((profile) => [profile.id as string, profile]));
  if (options.colour_events_by_person && profileIds.length) {
    const colorId = nearestGoogleEventColour(String(byId.get(profileIds[0])?.colour ?? ""));
    if (colorId) patch.colorId = colorId;
  }
  if (!options.invite_linked_adults) return false;
  const linked = await Promise.all((profiles ?? []).filter((profile) => profile.linked_user_id).map(async (profile) => ({
    id: profile.id as string,
    email: (await admin.auth.admin.getUserById(profile.linked_user_id)).data.user?.email?.toLowerCase(),
  })));
  const { data: owner, error: ownerError } = await admin.from("google_calendar_connections").select("provider_email").eq("id", connectionId).maybeSingle();
  if (ownerError) throw ownerError;
  patch.attendees = mergeHouseholdAttendees(
    currentAttendees,
    linked.flatMap((person) => person.email ? [person.email] : []),
    linked.filter((person) => profileIds.includes(person.id)).flatMap((person) => person.email ? [person.email] : []),
    owner?.provider_email,
  );
  return true;
}
