// Dependency-free adapter smoke check; never contacts Google or reads secrets.
import assert from "node:assert/strict";
import { drivingSeconds } from "../supabase/functions/_shared/googleRoutes.ts";
const originalFetch = globalThis.fetch;
try {
  let request;
  globalThis.fetch = async (url, init) => {
    request = { url, init };
    return new Response(JSON.stringify({ routes: [{ duration: "601.4s" }] }));
  };
  assert.equal(await drivingSeconds("fake-key", { latitude: -33, longitude: 151 }, "School"), 602);
  assert.equal(request.url, "https://routes.googleapis.com/directions/v2:computeRoutes");
  assert.equal(request.init.headers["X-Goog-FieldMask"], "routes.duration");
  assert.equal(JSON.parse(request.init.body).routingPreference, "TRAFFIC_AWARE");
  globalThis.fetch = async () => new Response('{"routes":[]}');
  await assert.rejects(drivingSeconds("fake-key", { latitude: 0, longitude: 0 }, "School"), /No driving route/);
  globalThis.fetch = async () => new Response(null, { status: 429 });
  await assert.rejects(drivingSeconds("fake-key", { latitude: 0, longitude: 0 }, "School"), /quota/);
  console.log("Routes adapter smoke check passed: request shape, rounding, no-route and quota failures.");
} finally { globalThis.fetch = originalFetch; }
