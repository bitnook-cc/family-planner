import { supabase } from "./supabase/client";

export interface GooglePlaceSuggestion {
  id: string;
  name: string;
  primaryText: string;
  secondaryText: string | null;
}

export interface GooglePlaceDetails {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
}

async function invokeGooglePlaces<T>(body: Record<string, unknown>) {
  if (!supabase) throw new Error("Supabase is not configured");
  const { data, error } = await supabase.functions.invoke<T>("google-places", { body });
  if (error) throw error;
  if (!data) throw new Error("The location service returned no data");
  return data;
}

export async function autocompleteGooglePlaces(
  householdId: string,
  query: string,
  sessionToken: string,
) {
  const result = await invokeGooglePlaces<{ suggestions: GooglePlaceSuggestion[] }>({
    action: "autocomplete",
    householdId,
    query,
    sessionToken,
  });
  return result.suggestions;
}

export async function getGooglePlaceDetails(
  householdId: string,
  placeId: string,
  sessionToken: string,
) {
  const result = await invokeGooglePlaces<{ place: GooglePlaceDetails }>({
    action: "details",
    householdId,
    placeId,
    sessionToken,
  });
  return result.place;
}
