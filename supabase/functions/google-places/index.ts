import { autocompleteGooglePlaces, getGooglePlaceDetails } from "../_shared/googlePlaces.ts";
import { corsHeaders, isAllowedRequestOrigin, json } from "../_shared/http.ts";
import { adminClient, authenticatedUser } from "../_shared/supabase.ts";

interface GooglePlacesRequest {
  action?: "autocomplete" | "details";
  householdId?: string;
  query?: string;
  placeId?: string;
  sessionToken?: string;
}

function validSessionToken(value: string) {
  return /^[A-Za-z0-9_-]{16,128}$/.test(value);
}

async function belongsToHousehold(userId: string, householdId: string) {
  const { data, error } = await adminClient()
    .from("household_members")
    .select("household_id")
    .eq("household_id", householdId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return Boolean(data);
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
  const body = await request.json().catch(() => null) as GooglePlacesRequest | null;
  const householdId = body?.householdId?.trim() ?? "";
  const sessionToken = body?.sessionToken?.trim() ?? "";
  if (!householdId || !validSessionToken(sessionToken)) {
    return json(request, { error: "A household and valid Places session are required" }, 400);
  }

  try {
    if (!await belongsToHousehold(user.id, householdId)) {
      return json(request, { error: "Forbidden" }, 403);
    }
    const apiKey = Deno.env.get("GOOGLE_MAPS_API_KEY")?.trim();
    if (!apiKey) return json(request, { error: "Google Places is not configured" }, 503);

    if (body?.action === "autocomplete") {
      const query = body.query?.trim() ?? "";
      if (query.length < 2 || query.length > 500) {
        return json(request, { error: "Enter between 2 and 500 location characters" }, 400);
      }
      return json(request, {
        suggestions: await autocompleteGooglePlaces(apiKey, query, sessionToken),
      });
    }

    if (body?.action === "details") {
      const placeId = body.placeId?.trim() ?? "";
      if (!placeId || placeId.length > 512) {
        return json(request, { error: "A valid place is required" }, 400);
      }
      return json(request, {
        place: await getGooglePlaceDetails(apiKey, placeId, sessionToken),
      });
    }

    return json(request, { error: "Unknown action" }, 400);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Google Places request failed");
    return json(request, { error: "Location suggestions are unavailable" }, 502);
  }
});
