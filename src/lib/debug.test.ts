import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.resetModules();
  vi.restoreAllMocks();
});

describe("debug log", () => {
  it("records nothing unless debug mode is on", async () => {
    const debug = await import("./debug");
    debug.debugLog("request", "GET rest/tasks → 200");
    expect(debug.debugEnabled).toBe(false);
    expect(debug.debugEntries()).toHaveLength(0);
  });

  it("records entries, counts the busiest ones and dumps them when on", async () => {
    localStorage.setItem("homebase:debug", "1");
    vi.spyOn(console, "debug").mockImplementation(() => undefined);
    const debug = await import("./debug");
    debug.debugLog("request", "POST functions/google-calendar [events] → 502");
    debug.debugLog("request", "POST functions/google-calendar [events] → 502");
    debug.debugLog("calendar-sync", "sync failed");

    expect(debug.debugEnabled).toBe(true);
    expect(debug.debugCount("request")).toBe(2);
    expect(debug.debugSummary()[0]).toEqual({ key: "request: POST functions/google-calendar [events] → 502", count: 2 });
    const dump = JSON.parse(debug.debugDump()) as { pageLoads: string[]; entries: { message: string }[] };
    expect(dump.pageLoads).toHaveLength(1);
    expect(dump.entries.some((entry) => entry.message === "sync failed")).toBe(true);
  });

  it("logs the edge-function action and status without headers", async () => {
    localStorage.setItem("homebase:debug", "1");
    vi.spyOn(console, "debug").mockImplementation(() => undefined);
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 409 }));
    const debug = await import("./debug");
    await debug.debugFetch("https://example.supabase.co/functions/v1/google-calendar", {
      method: "POST",
      headers: { Authorization: "Bearer secret" },
      body: JSON.stringify({ action: "list", householdId: "h1" }),
    });
    const entry = debug.debugEntries().find((candidate) => candidate.category === "request");
    expect(entry?.message).toBe("POST functions/google-calendar [list] → 409");
    expect(JSON.stringify(entry)).not.toContain("secret");
  });
});
