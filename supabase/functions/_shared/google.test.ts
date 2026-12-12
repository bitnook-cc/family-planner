import { afterEach, describe, expect, it, vi } from "vitest";
import { CalendarApiError, GoogleTokenError, deleteGoogleCalendarEvent, insertGoogleCalendarEvent, listGoogleCalendarChanges, mutateGoogleCalendarEvent, putGoogleCalendarEvent, watchGoogleCalendarEvents } from "./google";

afterEach(() => vi.restoreAllMocks());
const event = { id: "a12345", summary: "School", start: { date: "2026-09-01" }, end: { date: "2026-09-03" } };

describe("Google Calendar writes", () => {
  it("patches with the displayed version without replacing unspecified guest data", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(event)));
    await mutateGoogleCalendarEvent("token", "school@example.test", event.id, '"etag-1"', event);
    const [url, options] = fetch.mock.calls[0];
    expect(String(url)).toContain("school%40example.test");
    expect(String(url)).toContain("sendUpdates=all");
    expect(options).toMatchObject({ method: "PATCH", headers: { "If-Match": '"etag-1"' } });
    expect(JSON.parse(String(options?.body))).not.toHaveProperty("attendees");
  });
  it("surfaces a stale version for the editor to resolve", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 412 }));
    await expect(mutateGoogleCalendarEvent("token", "family", event.id, "old", event)).rejects.toBeInstanceOf(CalendarApiError);
  });
  it("recovers the existing event when a create response was lost", async () => {
    const fetch = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(null, { status: 409 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(event)));
    expect(await insertGoogleCalendarEvent("token", "family", event)).toEqual(event);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(String(fetch.mock.calls[1][0])).toContain(`/events/${event.id}`);
  });
});

describe("Google Calendar mirror and push helpers", () => {
  it("creates a mirrored event under its fixed id when it does not exist yet", async () => {
    const fetch = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("", { status: 404 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(event)));
    await putGoogleCalendarEvent("token", "home@example.test", event);
    expect(fetch.mock.calls[0][1]).toMatchObject({ method: "PUT" });
    expect(String(fetch.mock.calls[0][0])).toContain(`/events/${event.id}?sendUpdates=none`);
    expect(fetch.mock.calls[1][1]).toMatchObject({ method: "POST" });
    expect(JSON.parse(String(fetch.mock.calls[1][1]?.body))).toMatchObject({ id: event.id });
  });

  it("treats an already deleted event as deleted", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("", { status: 410 }));
    await expect(deleteGoogleCalendarEvent("token", "home", "a1")).resolves.toBeUndefined();
  });

  it("reports incremental changes and surfaces an expired sync token", async () => {
    const fetch = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [{ id: "x" }], nextPageToken: "p2" })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [], nextSyncToken: "s2" })));
    await expect(listGoogleCalendarChanges("token", "home", "s1")).resolves.toEqual({ changed: true, nextSyncToken: "s2" });
    expect(String(fetch.mock.calls[0][0])).toContain("syncToken=s1");
    expect(String(fetch.mock.calls[1][0])).toContain("pageToken=p2");

    fetch.mockResolvedValueOnce(new Response("", { status: 410 }));
    await expect(listGoogleCalendarChanges("token", "home", "old")).rejects.toMatchObject({ status: 410 });
  });

  it("registers a web hook channel with its secret token", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
      id: "c1", resourceId: "r1", expiration: "1800000000000",
    })));
    const result = await watchGoogleCalendarEvents("token", "home@example.test", {
      id: "c1", address: "https://x.supabase.co/functions/v1/google-calendar-webhook", token: "secret", ttlSeconds: 60,
    });
    expect(String(fetch.mock.calls[0][0])).toContain("home%40example.test/events/watch");
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toMatchObject({ type: "web_hook", token: "secret", params: { ttl: "60" } });
    expect(result).toEqual({ id: "c1", resourceId: "r1", expiresAt: new Date(1800000000000) });
  });
});

describe("GoogleTokenError", () => {
  it("asks for a reconnect when Google rejects the stored grant", () => {
    expect(new GoogleTokenError(400, "invalid_grant").needsReconnect).toBe(true);
    expect(new GoogleTokenError(400, "invalid_grant").message).toBe("Google token exchange failed (400: invalid_grant)");
    expect(new GoogleTokenError(500, null).needsReconnect).toBe(false);
  });
});
