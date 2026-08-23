import { corsHeaders, isAllowedRequestOrigin, json } from "../_shared/http.ts";
import { adminClient, authenticatedUser } from "../_shared/supabase.ts";
import { searchWeatherLocations, weatherForecast } from "../_shared/weather.ts";

interface WeatherRequest {
  action?: "forecast" | "searchLocations";
  householdId?: string;
  query?: string;
}

interface HouseholdWeatherRecord {
  id: string;
  timezone: string;
  weather_location_name: string | null;
  weather_latitude: number | null;
  weather_longitude: number | null;
}

async function householdWeather(userId: string, householdId?: string) {
  if (!householdId) throw new Error("Household is required");
  const admin = adminClient();
  const { data: membership, error: membershipError } = await admin
    .from("household_members")
    .select("household_id")
    .eq("household_id", householdId)
    .eq("user_id", userId)
    .maybeSingle();
  if (membershipError || !membership) {
    throw membershipError ?? new Error("Household membership not found");
  }

  const { data, error } = await admin
    .from("households")
    .select(
      "id, timezone, weather_location_name, weather_latitude, weather_longitude",
    )
    .eq("id", householdId)
    .single<HouseholdWeatherRecord>();
  if (error || !data) throw error ?? new Error("Household not found");
  return data;
}

Deno.serve(async (request) => {
  if (!isAllowedRequestOrigin(request)) {
    return new Response("Forbidden", { status: 403, headers: { Vary: "Origin" } });
  }
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(request) });
  }
  if (request.method !== "POST") return json(request, { error: "Method not allowed" }, 405);

  const user = await authenticatedUser(request);
  if (!user) return json(request, { error: "Unauthorized" }, 401);
  const body = await request.json().catch(() => null) as WeatherRequest | null;

  try {
    const household = await householdWeather(user.id, body?.householdId);
    if (body?.action === "searchLocations") {
      const query = body.query?.trim() ?? "";
      if (query.length < 2 || query.length > 160) {
        return json(request, { error: "Enter at least two location characters" }, 400);
      }
      return json(request, { locations: await searchWeatherLocations(query) });
    }

    if (body?.action === "forecast") {
      if (
        household.weather_location_name === null ||
        household.weather_latitude === null ||
        household.weather_longitude === null
      ) {
        return json(request, { error: "Weather location is not configured" }, 409);
      }
      return json(request, {
        weather: await weatherForecast(
          household.weather_location_name,
          household.weather_latitude,
          household.weather_longitude,
          household.timezone,
        ),
      });
    }

    return json(request, { error: "Unknown action" }, 400);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Weather request failed");
    return json(request, { error: "Weather service is unavailable" }, 502);
  }
});
