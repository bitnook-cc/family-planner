import { afterEach, describe, expect, it, vi } from "vitest";
import { autocompleteGooglePlaces, getGooglePlaceDetails } from "./googlePlaces";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Google Places adapter", () => {
  it("normalizes autocomplete predictions and uses the supplied session token", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
      suggestions: [{
        placePrediction: {
          placeId: "ChIJsydney",
          text: { text: "Sydney NSW, Australia" },
          structuredFormat: {
            mainText: { text: "Sydney" },
            secondaryText: { text: "NSW, Australia" },
          },
        },
      }],
    }), { status: 200 }));

    await expect(autocompleteGooglePlaces("secret-key", "Sydney", "session-token-1234"))
      .resolves.toEqual([{
        id: "ChIJsydney",
        name: "Sydney NSW, Australia",
        primaryText: "Sydney",
        secondaryText: "NSW, Australia",
      }]);

    const [url, request] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://places.googleapis.com/v1/places:autocomplete");
    expect(new Headers(request?.headers).get("X-Goog-Api-Key")).toBe("secret-key");
    expect(JSON.parse(String(request?.body))).toEqual({
      input: "Sydney",
      sessionToken: "session-token-1234",
    });
  });

  it("requests only essential place fields and returns coordinates", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
      id: "ChIJhome",
      formattedAddress: "1 Example Street, Sydney NSW 2000, Australia",
      location: { latitude: -33.8678, longitude: 151.2073 },
    }), { status: 200 }));

    await expect(getGooglePlaceDetails("secret-key", "ChIJhome", "session-token-1234"))
      .resolves.toEqual({
        id: "ChIJhome",
        name: "1 Example Street, Sydney NSW 2000, Australia",
        latitude: -33.8678,
        longitude: 151.2073,
      });

    const [url, request] = fetchMock.mock.calls[0];
    expect(String(url)).toContain("/v1/places/ChIJhome?sessionToken=session-token-1234");
    expect(new Headers(request?.headers).get("X-Goog-FieldMask"))
      .toBe("id,formattedAddress,location");
  });
});
