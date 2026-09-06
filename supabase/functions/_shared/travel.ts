import { adminClient } from "./supabase.ts";
import { decryptSecret, encryptSecret } from "./crypto.ts";
import { listGoogleCalendarEvents, refreshGoogleAccessToken } from "./google.ts";
import { drivingSeconds } from "./googleRoutes.ts";

export async function syncTravel(householdId: string) {
  const admin = adminClient();
  const { data: h, error } = await admin.from("households").select("id,timezone,travel_enabled,travel_buffer_minutes,weather_latitude,weather_longitude").eq("id", householdId).single();
  if (error) throw error;
  if (!h.travel_enabled) { await admin.from("travel_plans").delete().eq("household_id", householdId); return; }
  const { data: claimed, error: claimError } = await admin.rpc("claim_travel_sync", { target_household: householdId });
  if (claimError) throw claimError;
  if (!claimed) return;
  try {
    const key = Deno.env.get("GOOGLE_MAPS_API_KEY");
    if (!key) throw new Error("Google Routes is not configured.");
    if (h.weather_latitude === null || h.weather_longitude === null) throw new Error("Set the household starting location in Settings.");
    const sourceResult = await admin.from("household_calendar_sources").select("calendar_id,connection_id,profile_ids").eq("household_id", householdId);
    const memberResult = await admin.from("household_members").select("user_id").eq("household_id", householdId);
    const profileResult = await admin.from("profiles").select("id,linked_user_id").eq("household_id", householdId);
    if (sourceResult.error || memberResult.error || profileResult.error) throw new Error("Household calendars could not be loaded.");
    const adults = (memberResult.data ?? []).map((m) => m.user_id as string);
    const profiles = await Promise.all((profileResult.data ?? []).map(async (p) => ({ ...p, email: p.linked_user_id ? (await admin.auth.admin.getUserById(p.linked_user_id)).data.user?.email?.toLowerCase() : undefined })));
    const candidates = [];
    const now = new Date();
    for (const source of sourceResult.data ?? []) {
      const { data: c, error } = await admin.from("google_calendar_connections").select("*").eq("id", source.connection_id).single();
      if (error || !c || !adults.includes(c.user_id)) throw new Error("A connected calendar needs attention.");
      let token = await decryptSecret(c.access_token_ciphertext, c.access_token_iv);
      if (Date.parse(c.access_token_expires_at) <= Date.now() + 60000) {
        const refresh = await refreshGoogleAccessToken(await decryptSecret(c.refresh_token_ciphertext, c.refresh_token_iv));
        token = refresh.access_token; const encrypted = await encryptSecret(token);
        const { error } = await admin.from("google_calendar_connections").update({ access_token_ciphertext: encrypted.ciphertext, access_token_iv: encrypted.iv, access_token_expires_at: new Date(Date.now() + refresh.expires_in * 1000).toISOString() }).eq("id", c.id);
        if (error) throw error;
      }
      const events = await listGoogleCalendarEvents(token, source.calendar_id, now.toISOString(), new Date(now.getTime() + 6 * 3600000).toISOString(), h.timezone);
      for (const event of events) {
        if (!event.start.dateTime || Date.parse(event.start.dateTime) <= now.getTime() || !event.location?.trim()) continue;
        let ids: string[] = [...source.profile_ids, ...profiles.filter((p) => p.email && event.attendees?.some((a) => a.email?.toLowerCase() === p.email && a.responseStatus !== "declined")).map((p) => p.id)];
        const encoded = event.extendedProperties?.shared?.familyPlannerProfileIds;
        if (encoded !== undefined) { try { const parsed: unknown = JSON.parse(encoded); ids = Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : []; } catch { ids = []; } }
        const assigned = profiles.filter((p) => ids.includes(p.id));
        const recipients = !assigned.length ? adults : [...new Set(assigned.flatMap((p) => p.linked_user_id && adults.includes(p.linked_user_id) ? [p.linked_user_id as string] : adults))];
        candidates.push({ event, calendar: source.calendar_id as string, recipients });
      }
    }
    candidates.sort((a, b) => Date.parse(a.event.start.dateTime!) - Date.parse(b.event.start.dateTime!));
    // Small-household cap. Estimates are temporary and never an authoritative calendar.
    const upcoming = candidates.slice(0, 6);
    const { data: old, error: oldError } = await admin.from("travel_plans").select("*").eq("household_id", householdId);
    if (oldError) throw oldError;
    const alive = new Set(upcoming.map((p) => `${p.calendar}:${p.event.id}`));
    for (const plan of old ?? []) if (!alive.has(`${plan.calendar_id}:${plan.event_id}`)) await admin.from("travel_plans").delete().eq("id", plan.id);
    for (const { event, calendar, recipients } of upcoming) {
      const fingerprint = JSON.stringify([event.etag, event.start, event.location, h.weather_latitude, h.weather_longitude, h.travel_buffer_minutes]);
      const cached = old?.find((p) => p.calendar_id === calendar && p.event_id === event.id && p.fingerprint === fingerprint && Date.parse(p.valid_until) > Date.now());
      let seconds = cached?.duration_seconds as number | undefined;
      if (seconds === undefined) {
        const configuredLimit = Number(Deno.env.get("GOOGLE_ROUTES_DAILY_LIMIT") ?? 100);
        const { data: allowed, error } = await admin.rpc("claim_routes_budget", { request_limit: Number.isFinite(configuredLimit) ? Math.max(1, Math.floor(configuredLimit)) : 100 });
        if (error || !allowed) throw new Error("Daily Homebase route budget reached. Check Google Maps directly.");
        seconds = await drivingSeconds(key, { latitude: h.weather_latitude, longitude: h.weather_longitude }, event.location!);
      }
      const { error } = await admin.from("travel_plans").upsert({ household_id: householdId, calendar_id: calendar, event_id: event.id, fingerprint,
        title: (event.summary || "Calendar event").slice(0, 200), destination: event.location, starts_at: event.start.dateTime,
        duration_seconds: seconds, leave_at: new Date(Date.parse(event.start.dateTime!) - (seconds + h.travel_buffer_minutes * 60) * 1000).toISOString(),
        recipient_ids: recipients, verified_at: new Date().toISOString(), estimated_at: cached?.estimated_at ?? new Date().toISOString(),
        valid_until: cached?.valid_until ?? new Date(Date.now() + 10 * 60000).toISOString(),
      }, { onConflict: "household_id,calendar_id,event_id" });
      if (error) throw error;
    }
  } catch (caught) {
    // Invalidate rather than push using an event or permission we could not verify.
    await admin.from("travel_plans").update({ verified_at: "1970-01-01T00:00:00Z" }).eq("household_id", householdId);
    await admin.from("travel_sync_state").update({ message: caught instanceof Error ? caught.message : "Travel estimates unavailable." }).eq("household_id", householdId);
  }
}
