import { afterEach, describe, expect, it, vi } from "vitest";
import { listAmbientMediaItems, recoverAmbientDevice } from "./googlePhotos";

afterEach(() => vi.restoreAllMocks());
describe("Ambient media requests", () => {
  it("recovers an unsaved device after an ambiguous create response", async () => {
    const fetch = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(null, { status: 409 }))
      .mockResolvedValueOnce(new Response("{}"))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "device-id", displayName: "Homebase" })));
    const device = await recoverAmbientDevice("token", "request-id", "Homebase");
    expect(device.id).toBe("device-id");
    expect(fetch.mock.calls[1][1]?.method).toBe("DELETE");
    expect(String(fetch.mock.calls[1][0])).toContain("/devices/request-id");
  });
  it("uses a single API version and passes album pagination through", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ mediaItems: [], nextPageToken: "next" })));
    expect(await listAmbientMediaItems("token", "device", "album", "page-2")).toEqual({ mediaItems: [], nextPageToken: "next" });
    const url = new URL(String(fetch.mock.calls[0][0]));
    expect(url.pathname).toBe("/v1/mediaItems");
    expect(url.searchParams.get("deviceId")).toBe("device");
    expect(url.searchParams.get("mediaSourceId")).toBe("album");
    expect(url.searchParams.get("pageToken")).toBe("page-2");
  });
});
