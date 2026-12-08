/**
 * Receives Google Calendar push notifications (events.watch) and the scheduled
 * maintenance call. Deployed without JWT verification: Google cannot send one.
 * Notifications are trusted only when the channel id and secret channel token
 * match a stored channel; maintenance requires the Supabase secret key.
 */
import { handleWatchNotification, maintainCalendars } from "../_shared/calendarServer.ts";
import { isServiceRequest } from "../_shared/supabase.ts";

const statusByResult = {
  ignored: 204,
  unchanged: 204,
  changed: 204,
  forbidden: 403,
  unknown: 404,
} as const;

Deno.serve(async (request) => {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });

  if (request.headers.has("x-goog-channel-id")) {
    try {
      const result = await handleWatchNotification(request.headers);
      return new Response(null, { status: statusByResult[result] });
    } catch (error) {
      console.error(error instanceof Error ? error.message : "Calendar notification failed");
      // Google retries 5xx responses with backoff, which is what we want here.
      return new Response(null, { status: 500 });
    }
  }

  if (!isServiceRequest(request)) return new Response("Unauthorized", { status: 401 });
  const body = await request.json().catch(() => null) as { action?: string } | null;
  if (body?.action !== "maintain") return Response.json({ error: "Unknown action" }, { status: 400 });
  try {
    return Response.json(await maintainCalendars());
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Calendar maintenance failed");
    return Response.json({ error: "Calendar maintenance failed" }, { status: 502 });
  }
});
