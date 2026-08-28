# Vercel deployment

Homebase is a static Vite single-page application. Supabase remains the backend for authentication, database access, Realtime, and the Google Calendar, weather, and Web Push Edge Functions.

## 1. Prepare the backend

Apply all database migrations and deploy the Supabase Edge Functions before the first frontend deployment:

```powershell
.\scripts\update-supabase.ps1 -IncludeDatabase
```

Set the production app origin as the Supabase Edge Function `APP_URL` secret. This must be the final HTTPS origin without a trailing slash, for example `https://homebase.example.com`. Set `ALLOWED_ORIGINS` to the comma-separated exact browser origins that may call the hosted functions, including the production origin and any local development origins. Keep the Google OAuth client secret, token-encryption key, Supabase access token, and database password in Supabase or the local gitignored `.env`; never add them to Vercel.

Generate and configure the VAPID keys and one-minute Supabase Cron dispatch described in the [push notification setup](push-notifications.md). The push control remains disabled until its public key is present in the frontend deployment.

The initial Open-Meteo weather adapter does not require a frontend key or an additional Vercel environment variable. Provider attribution is rendered in the application. Re-evaluate the provider's commercial terms before a public commercial launch.

## 2. Create the Vercel project

Import the repository into Vercel with the repository root as the project root. The committed configuration selects Vite, runs `pnpm build`, publishes `dist`, enables React Router deep links, and prevents stale service-worker and manifest responses.

The project pins Node 24 and a Vercel-supported pnpm 10 release. Let Vercel detect pnpm from `pnpm-lock.yaml`; do not override the Install Command in project settings.

In the Vercel project, open **Analytics** and enable Web Analytics. Homebase mounts Vercel's generic React analytics component at the application root, so page views include the sign-in, setup, and authenticated React Router surfaces. Redeploy after enabling Analytics so Vercel provisions its collection routes.

## 3. Configure browser-safe environment variables

Add these variables to both **Production** and **Preview** in **Project Settings → Environment Variables**:

```dotenv
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
VITE_WEB_PUSH_PUBLIC_KEY=your-vapid-public-key
```

All three values are intentionally public and are bundled into the browser application. Supabase Row Level Security is the data-access boundary. Do not add `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, Google OAuth secrets, the token-encryption key, or the VAPID private key to Vercel.

Environment-variable changes only affect new deployments, so redeploy after adding or changing them.

## 4. Configure authentication URLs

After the production domain is known:

1. In Supabase **Authentication → URL Configuration**, set the Site URL to the production origin.
2. Add `https://<production-domain>/auth/callback` to the Supabase redirect allow list.
3. If login must work on Vercel preview deployments, add an appropriately scoped preview wildcard redirect in Supabase. Avoid a broader wildcard than necessary.
4. Set the Supabase Edge Function `APP_URL` secret to the production origin and set `ALLOWED_ORIGINS` to the required exact production and development origins.
5. Apply the OAuth return-origin migration and redeploy the functions.

The Google OAuth client redirect URIs remain the Supabase Auth callback and the Supabase Calendar Edge Function callback; the Vercel domain is not added directly to the Google OAuth client.

## 5. Verify the deployment

Check these paths on the deployed origin:

- `/` loads the sign-in or planner screen.
- `/calendar`, `/reminders`, `/shopping`, and `/settings` load directly without a Vercel 404.
- Google sign-in returns to `/auth/callback` and restores the app session.
- Connecting Google Calendar returns to the production app rather than localhost.
- The browser can install the PWA and a subsequent deployment updates its service worker.
- Settings offers the native install prompt in Chrome/Edge, or the appropriate manual install instructions in browsers without that API.
- A deliberately enabled phone receives an assigned-task notification while Homebase is closed.

## References

- [Vercel: Vite deployments](https://vercel.com/docs/frameworks/frontend/vite)
- [Vercel: environment variables](https://vercel.com/docs/environment-variables)
- [Vercel: package managers](https://vercel.com/docs/package-managers)
- [Vercel: project configuration](https://vercel.com/docs/project-configuration/vercel-json)
