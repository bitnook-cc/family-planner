# Google Photos picture mode setup

Homebase uses the Google Photos **Ambient API**, which is designed for slideshows on shared displays and photo-frame devices. It does not use the regular Photos Library API: since March 2025, that API can only list content created by the application and cannot browse a user's existing albums.

The connection is separate from Google sign-in and Google Calendar. Tokens stay encrypted in Supabase, while inactivity timing, picture timing, and the active album filter are saved locally on each Homebase device.

## 1. Enable the Ambient API

1. Open the Google Cloud project used by Homebase.
2. Go to **APIs & Services → Library**.
3. Search for **Google Photos Ambient API** and enable it.
4. Keep the OAuth consent screen in testing mode and include every Google account that will configure picture mode as a test user.

## 2. Create the correct OAuth client

Go to **APIs & Services → Credentials**, create an OAuth client, and choose **TVs and Limited Input devices** as the application type. A Web application client cannot be used for this flow.

Copy the client ID and client secret. Do not reuse the Calendar web client values unless that credential is actually the required limited-input client type.

## 3. Set Supabase secrets

Picture mode reuses `GOOGLE_TOKEN_ENCRYPTION_KEY`, `APP_URL`, and `ALLOWED_ORIGINS` from the Calendar integration. Add the two Ambient-specific secrets:

```dotenv
GOOGLE_PHOTOS_CLIENT_ID=<tv-and-limited-input-client-id>
GOOGLE_PHOTOS_CLIENT_SECRET=<tv-and-limited-input-client-secret>
```

These are server-only values. Do not create `VITE_GOOGLE_PHOTOS_*` variables and do not add them to Vercel.

Apply the database migration and deploy the Edge Function:

```powershell
.\scripts\update-supabase.ps1 -IncludeDatabase
```

## 4. Connect a household display

1. Open **Settings → Picture mode** in Homebase.
2. Select **Connect**.
3. Open the Google verification link on a phone or another browser and enter the displayed code.
4. Approve the Ambient permission and choose the albums or photo collections that the display may use.
5. Return to Homebase and refresh the album list if it has not updated yet.
6. Enable automatic picture mode, choose the idle delay, slide interval, and either all selected albums or one album.

The **Manage albums** link returns to Google Photos whenever the source selection needs to change. Disconnecting removes the Homebase ambient device but does not delete any photos or albums.

## Behavior and limits

- Google automatically filters unsuitable shared-display content such as screenshots, documents, poor-quality images, and potentially sensitive items.
- Homebase loads up to 100 items for a rotation and refreshes the short-lived Google media URLs before they expire.
- Google limits Ambient media-list calls to 240 requests per device per day. Homebase caches each rotation so normal use remains comfortably below that limit.
- Public applications using the Ambient API must complete Google's OAuth verification. Test-mode accounts can be used during private development.

## Official references

- [About the Google Photos Ambient API](https://developers.google.com/photos/ambient/guides/about)
- [Configure an Ambient API app](https://developers.google.com/photos/ambient/guides/configure-your-app)
- [Ambient device and media flow](https://developers.google.com/photos/ambient/guides/get-started)
- [List ambient media items](https://developers.google.com/photos/ambient/reference/rest/v1/mediaItems/list)
