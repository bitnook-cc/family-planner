import { corsHeaders, isAllowedRequestOrigin, json } from "../_shared/http.ts";
import { adminClient } from "../_shared/supabase.ts";
import {
  hashPushActionToken,
  parsePushActionRequest,
  pushActionStatus,
} from "../_shared/pushActions.ts";

// Notification action buttons ("Done", "Snooze 10 min") post here from the
// service worker, which has no user session. Gateway JWT verification is off;
// the random per-notification token is the only credential, and only its
// SHA-256 hash is stored. apply_push_action validates expiry and scope.
Deno.serve(async (request) => {
  if (!isAllowedRequestOrigin(request)) {
    return new Response("Forbidden", { status: 403, headers: { Vary: "Origin" } });
  }
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(request) });
  }
  if (request.method !== "POST") return json(request, { error: "Method not allowed" }, 405);

  const parsed = parsePushActionRequest(await request.json().catch(() => null));
  if (!parsed) return json(request, { error: "Notification action is invalid" }, 400);

  try {
    const { data, error } = await adminClient().rpc("apply_push_action", {
      target_token_hash: await hashPushActionToken(parsed.token),
      requested_action: parsed.action,
    });
    if (error) throw error;
    const status = pushActionStatus(data);
    return json(request, status === 200 ? { result: data } : { error: "Notification action is no longer available" }, status);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Notification action failed");
    return json(request, { error: "Notification action service is unavailable" }, 502);
  }
});
