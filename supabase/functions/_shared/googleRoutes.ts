export async function drivingSeconds(key: string, origin: { latitude: number; longitude: number }, destination: string) {
  const response = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
    method: "POST", signal: AbortSignal.timeout(8000),
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": "routes.duration" },
    body: JSON.stringify({ origin: { location: { latLng: origin } }, destination: { address: destination },
      travelMode: "DRIVE", routingPreference: "TRAFFIC_AWARE", computeAlternativeRoutes: false }),
  });
  if (!response.ok) throw new Error("Google Routes unavailable. Check Routes API access and quota.");
  const body = await response.json() as { routes?: { duration?: string }[] };
  const match = body.routes?.[0]?.duration?.match(/^(\d+(?:\.\d+)?)s$/);
  if (!match) throw new Error("No driving route was found.");
  return Math.ceil(Number(match[1]));
}
