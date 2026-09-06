import { corsHeaders, isAllowedRequestOrigin, json } from "../_shared/http.ts";
import { adminClient, authenticatedUser } from "../_shared/supabase.ts";
import { syncTravel } from "../_shared/travel.ts";
Deno.serve(async (request) => {
  if (!isAllowedRequestOrigin(request)) return new Response("Forbidden", { status: 403 });
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(request) });
  if (request.method !== "POST") return json(request, { error: "Method not allowed" }, 405);
  const user = await authenticatedUser(request);
  if (!user) return json(request, { error: "Unauthorized" }, 401);
  const body = await request.json().catch(() => null) as { householdId?: string } | null;
  if (!body?.householdId) return json(request, { error: "Household required" }, 400);
  try {
    const admin = adminClient();
    const { data, error } = await admin.from("household_members").select("user_id").eq("household_id", body.householdId).eq("user_id", user.id).maybeSingle();
    if (error || !data) return json(request, { error: "Forbidden" }, 403);
    await syncTravel(body.householdId);
    const plans = await admin.from("travel_plans").select("id,title,destination,starts_at,duration_seconds,leave_at,estimated_at,verified_at,valid_until").eq("household_id", body.householdId).gt("starts_at", new Date().toISOString()).gt("valid_until", new Date().toISOString()).order("starts_at");
    const state = await admin.from("travel_sync_state").select("message").eq("household_id", body.householdId).maybeSingle();
    if (plans.error || state.error) throw new Error("Travel unavailable");
    return json(request, { plans: plans.data ?? [], message: state.data?.message ?? null });
  } catch { return json(request, { error: "Travel estimates are unavailable." }, 502); }
});
