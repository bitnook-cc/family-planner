import { afterEach, describe, expect, it, vi } from "vitest";
import { drivingSeconds } from "./googleRoutes";
afterEach(() => vi.restoreAllMocks());
describe("traffic-aware routes", () => {
  it("uses a minimal traffic-aware driving request and rounds duration up", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ routes: [{ duration: "601.4s" }] })));
    expect(await drivingSeconds("server-key", { latitude: -33, longitude: 151 }, "School")).toBe(602);
    const [, options] = fetch.mock.calls[0];
    expect(JSON.parse(String(options?.body))).toMatchObject({ travelMode: "DRIVE", routingPreference: "TRAFFIC_AWARE", destination: { address: "School" } });
    expect(options?.headers).toMatchObject({ "X-Goog-FieldMask": "routes.duration" });
  });
  it("does not invent a duration if no driving route exists", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response('{"routes":[]}'));
    await expect(drivingSeconds("key", { latitude: 0, longitude: 0 }, "Remote place")).rejects.toThrow("No driving route");
  });
});
