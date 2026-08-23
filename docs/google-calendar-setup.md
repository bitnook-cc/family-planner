# Google authentication and Calendar setup

Homebase uses two deliberately separate Google grants:

1. **Supabase Auth** requests only identity scopes so an adult can sign into Homebase.
2. **Google Calendar connection** is started explicitly during first-run setup or later from Settings. Supabase Edge Functions request offline Calendar access, encrypt the returned credentials, and make Calendar API calls server-side.

This prevents Calendar refresh tokens from being stored in browser state. Supabase Auth does not retain or refresh provider tokens for application use, so Calendar access must stay behind the Edge Function boundary.

## 1. Create the projects

1. Create a Supabase project.
2. Create or select a Google Cloud project.
3. Enable the Google Calendar API.
4. Configure the Google Auth Platform branding, audience, and test users.
5. Create a **Web application** OAuth client.

Add these authorized redirect URIs to that Google client:

- `https://<project-ref>.supabase.co/auth/v1/callback`
- `https://<project-ref>.supabase.co/functions/v1/google-calendar-callback`

For local Supabase Auth, also add `http://127.0.0.1:54321/auth/v1/callback`.

The Calendar flow currently requests identity plus the granular event, calendar-list, and calendar-management scopes needed by this integration slice. Calendar sharing is not implemented yet, so the app does not request an ACL scope. When sharing is added, Google's current write scope is `https://www.googleapis.com/auth/calendar.acls` (plural). Keep the Google OAuth application in testing mode until its consent screen and sensitive-scope verification are ready.

## 2. Configure Supabase Auth

In **Authentication → Providers → Google**, enable Google and enter the OAuth client ID and client secret. Add these redirect allow-list entries under Supabase URL configuration:

- `http://localhost:5173/auth/callback`
- the production app URL followed by `/auth/callback`

Set the Supabase Site URL to the production app origin when deploying.

## 3. Configure the browser

Copy `.env.example` to `.env` and set only browser-safe values:

```dotenv
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

Restart `docker compose` after changing Vite environment values.

## 4. Apply and update the backend

The CLI is installed in the project container. Add these CLI-only values to the gitignored root `.env` file:

```dotenv
SUPABASE_PROJECT_REF=<project-ref>
SUPABASE_ACCESS_TOKEN=sbp_...
SUPABASE_DB_PASSWORD=<database-password>
```

Deploy every function under `supabase/functions`:

```powershell
.\scripts\update-supabase.ps1
```

Apply pending migrations first and then deploy every function:

```powershell
.\scripts\update-supabase.ps1 -IncludeDatabase
```

The script passes credentials to an ephemeral CLI container through process environment variables, does not print them, and restores any previous process values before exiting. Function-specific JWT verification remains defined in `supabase/config.toml`, including the public OAuth callback.

The migrations create households, adult/child profiles, invitation and membership policies, encrypted Google connection records, local event-colour overrides, and short-lived OAuth states. An account can belong to exactly one household. A new Google-authenticated adult creates a household and linked owner profile unless its email matches a pending invitation; an invited signup joins the existing household and can claim a profile selected for promotion.

After signing in, the setup flow requires the first adult to connect Google Calendar and select an existing writable calendar as the household default, or create a new secondary calendar. Other invited adults use that same household connection. The dashboard and day/week/month views read live events from the selected calendar. If the saved connection is unavailable during setup, an adult can retry, reconnect, or remove the Homebase link without deleting the Google Calendar. Calendar management, profile administration, invitations, reconnect and removal, optional local settings PIN, and sign-out live under Settings. The Calendar page can create timed or all-day Google events, store profile assignments in shared extended properties, and apply Homebase-only colour overrides.

## 5. Set Edge Function secrets

Generate a random 32-byte AES key and encode it as base64. For example, with OpenSSL:

```sh
openssl rand -base64 32
```

Set these secrets in Supabase:

```dotenv
APP_URL=https://homebase.example.com
ALLOWED_ORIGINS=https://homebase.example.com,http://localhost:5173,http://127.0.0.1:5173
GOOGLE_OAUTH_CLIENT_ID=<google-web-client-id>
GOOGLE_OAUTH_CLIENT_SECRET=<google-web-client-secret>
GOOGLE_OAUTH_REDIRECT_URI=https://<project-ref>.supabase.co/functions/v1/google-calendar-callback
GOOGLE_TOKEN_ENCRYPTION_KEY=<base64-encoded-32-byte-key>
```

Use the production app origin for `APP_URL`. It is the safe OAuth fallback and is always allowed. `ALLOWED_ORIGINS` is a comma-separated list of additional exact browser origins that may call the hosted Edge Function; include local development origins as shown when local Homebase should use the hosted backend. Supabase automatically supplies its URL and publishable/secret keys to hosted Edge Functions.

## Security boundary

- Browser code receives only the Supabase URL and publishable key.
- Google Calendar tokens are encrypted with AES-256-GCM before database storage.
- Calendar credential and OAuth-state tables intentionally expose no client RLS policy.
- Calendar API calls require an authenticated Supabase user JWT.
- OAuth state is random, stored only as a hash, expires after ten minutes, and is single-use. Its server-only record also stores the validated initiating app origin.
- The callback redirects only to the origin stored with a valid OAuth state or to `APP_URL`; it never accepts an arbitrary redirect target.
- Browser calls are limited to `APP_URL` and the exact origins in `ALLOWED_ORIGINS`. Requests without an `Origin` header still rely on endpoint authentication.

## Official references

- [Supabase: Login with Google](https://supabase.com/docs/guides/auth/social-login/auth-google)
- [Supabase: Provider tokens](https://supabase.com/docs/guides/auth/social-login)
- [Supabase: Securing Edge Functions](https://supabase.com/docs/guides/functions/auth)
- [Supabase: Edge Function CORS](https://supabase.com/docs/guides/functions/cors)
- [Supabase: Edge Function secrets](https://supabase.com/docs/guides/functions/secrets)
- [Google: OAuth for web server applications](https://developers.google.com/identity/protocols/oauth2/web-server)
- [Google Calendar: CalendarList.list](https://developers.google.com/workspace/calendar/api/v3/reference/calendarList/list)
- [Google Calendar: Calendars.insert](https://developers.google.com/workspace/calendar/api/v3/reference/calendars/insert)
- [Google Calendar: Events.list](https://developers.google.com/workspace/calendar/api/v3/reference/events/list)
