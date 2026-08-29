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

interface AutocompleteResponse {
  suggestions?: Array<{
    placePrediction?: {
      placeId?: string;
      text?: { text?: string };
      structuredFormat?: {
        mainText?: { text?: string };
        secondaryText?: { text?: string };
      };
    };
  }>;
}

interface PlaceDetailsResponse {
  id?: string;
  formattedAddress?: string;
  location?: {
    latitude?: number;
    longitude?: number;
  };
}

async function googleResponse<T>(response: Response) {
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Google Places request failed (${response.status})${detail ? `: ${detail}` : ""}`);
  }
  return response.json() as Promise<T>;
}

export async function autocompleteGooglePlaces(
  apiKey: string,
  input: string,
  sessionToken: string,
  fetcher: typeof fetch = fetch,
): Promise<GooglePlaceSuggestion[]> {
  const response = await fetcher("https://places.googleapis.com/v1/places:autocomplete", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": apiKey,
      "X-Goog-FieldMask": [
        "suggestions.placePrediction.placeId",
        "suggestions.placePrediction.text",
        "suggestions.placePrediction.structuredFormat",
      ].join(","),
    },
    body: JSON.stringify({ input, sessionToken }),
  });
  const data = await googleResponse<AutocompleteResponse>(response);

  return (data.suggestions ?? []).flatMap((suggestion) => {
    const prediction = suggestion.placePrediction;
    const id = prediction?.placeId?.trim();
    const name = prediction?.text?.text?.trim();
    if (!id || !name) return [];
    return [{
      id,
      name,
      primaryText: prediction.structuredFormat?.mainText?.text?.trim() || name,
      secondaryText: prediction.structuredFormat?.secondaryText?.text?.trim() || null,
    }];
  }).slice(0, 6);
}

export async function getGooglePlaceDetails(
  apiKey: string,
  placeId: string,
  sessionToken: string,
  fetcher: typeof fetch = fetch,
): Promise<GooglePlaceDetails> {
  const url = new URL(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`);
  url.searchParams.set("sessionToken", sessionToken);
  const response = await fetcher(url, {
    headers: {
      "X-Goog-Api-Key": apiKey,
      "X-Goog-FieldMask": "id,formattedAddress,location",
    },
  });
  const data = await googleResponse<PlaceDetailsResponse>(response);
  const id = data.id?.trim();
  const name = data.formattedAddress?.trim();
  const latitude = data.location?.latitude;
  const longitude = data.location?.longitude;
  if (!id || !name || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    throw new Error("Google Places returned incomplete place details");
  }
  return { id, name, latitude: latitude!, longitude: longitude! };
}
