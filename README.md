# Homebase

A wall-first family coordination app for a shared Android display, phones, and desktop browsers.

The product is built around one question:

> What does our family need to know or do right now?

## Status

The application now includes Supabase Google sign-in, one-household-per-account tenant isolation, invitation-aware signup, persisted adult/child profiles, an authenticated calendar setup flow, encrypted server-side Google Calendar OAuth storage, live event rendering and creation, shared profile assignments, planner-only event colour overrides, and Settings-based household administration. Calendar events begin syncing as soon as the signed-in household and selected calendar are known; an IndexedDB replica powers every calendar surface, refreshes periodically, and remains readable offline. Household tasks, recurring checklists, shopping items, and reminders are stored in Supabase with Realtime refresh and cached fallbacks. Weather for the configured household location is fetched through a server-side provider adapter and cached locally. Due reminders raise a full-screen alert and repeat an audible signal on the active device until a household member acknowledges that occurrence. Google Calendar remains authoritative for events whenever Supabase is configured.

## Planning documents

- [Product requirements](docs/requirements.md)
- [Technical approach](docs/technical-approach.md)
- [Google authentication and Calendar setup](docs/google-calendar-setup.md)
- [Vercel deployment](docs/vercel-deployment.md)

## Working assumptions

- The primary wall device is a 14-inch Android tablet mounted in portrait orientation in the kitchen; the UI must also support landscape orientation.
- The application is an installable responsive web app rather than a native Android app.
- The wall display and personal devices share one household data set.
- The first release should be useful without AI, smart-home integration, or native mobile apps.

## Development

Docker is the only required development runtime. Node, pnpm, `node_modules`, and the pnpm package store live inside Docker; the host contains source files and the lockfile only.

Start the development server:

```sh
docker compose up --build
```

Then open <http://localhost:5173>.

Copy `.env.example` to `.env` and fill in the two browser-safe Supabase values to enable authentication. Keep Google client secrets and the token-encryption key in Supabase Edge Function secrets, never in `.env` or any `VITE_` variable. See the [integration setup guide](docs/google-calendar-setup.md).

The same gitignored `.env` can hold the CLI-only `SUPABASE_PROJECT_REF`, `SUPABASE_ACCESS_TOKEN`, and `SUPABASE_DB_PASSWORD` values. They are read only by the update script and are not exposed to Vite. Deploy every local Edge Function with:

```powershell
.\scripts\update-supabase.ps1
```

To apply pending database migrations before deploying all functions:

```powershell
.\scripts\update-supabase.ps1 -IncludeDatabase
```

Run validation inside the container:

```sh
docker compose run --rm web pnpm lint
docker compose run --rm web pnpm test
docker compose run --rm web pnpm build
```

The Supabase CLI is also installed inside the container:

```sh
docker compose run --rm web pnpm supabase --version
```

The Compose configuration uses named volumes for dependencies and package caching. To deliberately reset those generated volumes, stop the project and remove its volumes before starting it again:

```sh
docker compose down --volumes
```
