import { afterEach, describe, expect, it, vi } from "vitest";
import { CalendarApiError, insertGoogleCalendarEvent, mutateGoogleCalendarEvent } from "./google";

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
