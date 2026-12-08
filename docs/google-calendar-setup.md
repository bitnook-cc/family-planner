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

The Calendar flow currently requests identity plus the granular event, calendar-list, and calendar-management scopes needed by this integration slice. Homebase does not share calendars itself (families share the Homebase task calendar in Google, see section 7), so the app does not request an ACL scope. When sharing is added, Google's current write scope is `https://www.googleapis.com/auth/calendar.acls` (plural). Keep the Google OAuth application in testing mode until its consent screen and sensitive-scope verification are ready.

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

## 6. Push sync (changes in seconds)

Homebase registers a Google push channel (`events.watch`) for every selected source calendar. Google then calls the `google-calendar-webhook` Edge Function when something changes, for example an event added on a phone. The function checks the channel id and its secret channel token against the stored channel, asks Google for the changes since the last sync token (a full resync when Google answers `410 Gone`), and bumps the household row in `calendar_sync_signals`. Every open Homebase screen listens to that row through Supabase Realtime and syncs its local replica straight away. The 15-minute poll and the sync on focus or reconnect remain as fallbacks.

- The webhook address is `https://<project-ref>.supabase.co/functions/v1/google-calendar-webhook`. It is derived from `SUPABASE_URL`; set the optional `GOOGLE_CALENDAR_WEBHOOK_URL` secret only to override it. Google requires HTTPS, so a local `http://127.0.0.1:54321` backend skips push and keeps polling.
- Domain verification in Google Cloud is not needed for `events.watch` notifications to a Supabase function URL.
- The function is deployed with `verify_jwt = false` (Google cannot send a Supabase JWT). It accepts only requests for a stored channel with the matching token, or the scheduled call below with the Supabase secret key.
- Channels are created when a source is selected or the calendar status loads, and expire after seven days. The scheduled job renews them two days before expiry.

## 7. Phones and watches

Settings → Google Calendar has three opt-in switches:

- **Show tasks on phones** creates a secondary calendar named **Homebase** in the Google account of the adult who turns it on, and mirrors every dated task into it. A timed task becomes a 15-minute event and a task without a time becomes an all-day event. Repeats become a Google repeat rule, notes and assigned people go into the description with a link back to Homebase, and tasks with an alert ring on time (other timed tasks remind 10 minutes before). Completing a one-off task removes its event, while repeating tasks keep their series. Turning the switch off removes the mirrored events but keeps the empty calendar, so family subscriptions survive.
- **Colour events by person** gives events created or edited in Homebase the Google event colour closest to the first assigned person's colour.
- **Invite assigned adults** adds assigned adults who sign into Homebase with Google as guests on events created or edited in Homebase, without sending email.

To get task alerts on every phone and watch:

1. Turn on **Show tasks on phones**, then follow **open its sharing settings** (or open Google Calendar → Settings → Homebase).
2. Under **Share with specific people**, add each family member's Google account with **See all event details**.
3. Each person accepts the email, then turns the Homebase calendar on in the Google Calendar app. On iPhone, add the Google account under Settings → Calendar → Accounts, or use the Google Calendar app. Watches (Wear OS and Apple Watch) show the phone's calendar notifications.

The Homebase calendar is never offered as a source calendar, so tasks do not appear twice inside Homebase.

## 8. Schedule calendar maintenance

Clients ask the server to update the Homebase calendar a few seconds after any task change. A scheduled job also covers changes made while no Homebase screen is open, and renews push channels. It uses the same Vault secrets as the push notification job in [push-notifications.md](push-notifications.md); create them first if they do not exist.

```sql
select cron.schedule(
  'homebase-calendar-maintenance',
  '*/15 * * * *',
  $$
  select net.http_post(
    url := (
      select decrypted_secret
      from vault.decrypted_secrets
      where name = 'homebase_project_url'
    ) || '/functions/v1/google-calendar-webhook',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (
        select decrypted_secret
        from vault.decrypted_secrets
        where name = 'homebase_secret_key'
      ),
      'apikey', (
        select decrypted_secret
        from vault.decrypted_secrets
        where name = 'homebase_secret_key'
      )
    ),
    body := '{"action":"maintain"}'::jsonb,
    timeout_milliseconds := 60000
  );
  $$
);
```

Use `select * from cron.job;` to confirm that exactly one `homebase-calendar-maintenance` job exists.

## Security boundary

- Browser code receives only the Supabase URL and publishable key.
- Google Calendar tokens are encrypted with AES-256-GCM before database storage.
- Calendar credential and OAuth-state tables intentionally expose no client RLS policy.
- Calendar API calls require an authenticated Supabase user JWT.
- Push channel tokens are random, stored only as a hash, and never readable by browsers. Browsers can read only their household's `calendar_sync_signals` timestamp.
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
- [Google Calendar: Push notifications](https://developers.google.com/workspace/calendar/api/guides/push)
- [Google Calendar: Synchronize resources efficiently](https://developers.google.com/workspace/calendar/api/guides/sync)
