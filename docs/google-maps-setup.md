# Google Maps Platform setup

Homebase uses the Google Places API (New) for location suggestions in event creation and Settings. Requests pass through the authenticated `google-places` Supabase Edge Function, which verifies household membership. The Google Maps API key is never sent to the browser.

## 1. Enable Google Places

In the Google Cloud project used for Homebase:

1. Attach a billing account to the project.
2. Enable **Places API (New)**.
3. Create a dedicated API key for Homebase's server-side Maps requests.
4. Apply an API restriction that allows only **Places API (New)**. Review quota and budget alerts before public use.

Do not put this key in a `VITE_` variable. Supabase Edge Functions do not need this key to be part of the Google Calendar OAuth client or consent-screen test-user list.

## 2. Store the server-side key

Add the following secret under the Supabase project's Edge Function secrets:

```dotenv
GOOGLE_MAPS_API_KEY=<server-side-maps-api-key>
```

The secret name is also documented in `.env.example` for local operator reference. If you keep the value in the gitignored `.env`, do not pass that file to Vite and do not expose it through Docker Compose's browser environment.

## 3. Deploy and test

Deploy all functions, including `google-places`:

```powershell
.\scripts\update-supabase.ps1
```

Sign in locally or in production, then verify both flows:

1. Open Calendar, choose **Add event**, and type at least two characters in **Location**.
2. Open Settings and type in **Household location**. Selecting a result should save its formatted address and coordinates and refresh weather.

The client debounces keystrokes and uses one UUID session token for autocomplete plus the chosen Place Details lookup. A new session begins after each selection. Event location remains a free-text Google Calendar field when no suggestion is chosen; household weather location is saved only after a suggestion supplies coordinates.

Autocomplete results include the required Google Maps attribution. Before a public release, publish terms and privacy pages that incorporate Google's required terms, and review the Places content-storage rules for persisted household coordinates and formatted addresses.

## References

Optional driving estimates also require Routes API and its API-key restriction. See [milestone 3 setup and limits](milestone-3.md#enable-travel-after-validation) for the server request budget, migration, consent and leave-time notification setup. The Places-only setup above does not enable driving estimates.

- [Places Autocomplete (New)](https://developers.google.com/maps/documentation/places/web-service/place-autocomplete)
- [Place Details (New)](https://developers.google.com/maps/documentation/places/web-service/place-details)
- [Places session tokens](https://developers.google.com/maps/documentation/places/web-service/using-session-tokens)
- [Places policies and attribution](https://developers.google.com/maps/documentation/places/web-service/policies)
- [Supabase Edge Function secrets](https://supabase.com/docs/guides/functions/secrets)
