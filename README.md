# Homebase

A wall-first family coordination app for a shared Android display, phones, and desktop browsers.

The product is built around one question:

> What does our family need to know or do right now?

## Status

The application now includes Supabase Google sign-in, one-household-per-account tenant isolation, invitation-aware signup, persisted adult/child profiles, an authenticated calendar setup flow, encrypted server-side Google Calendar OAuth storage, live event rendering and creation, shared profile assignments, planner-only event colour overrides, and Settings-based household administration. Calendar events begin syncing as soon as the signed-in household and selected calendar are known; an IndexedDB replica powers every calendar surface, refreshes periodically, and remains readable offline. Event and household locations use an authenticated, server-keyed Google Places typeahead. Household tasks—including recurring routines made from ordered subtasks—shopping items, and reminders are stored in Supabase with Realtime refresh and cached fallbacks. Weather for the configured household location is fetched through a server-side provider adapter and cached locally. Due reminders raise a full-screen alert and repeat an audible signal on the active device until a household member acknowledges that occurrence; Settings includes a one-shot sound test. Opt-in, per-device Web Push delivers task assignments and due-task notices when the PWA is closed; a durable Supabase outbox handles retries. Settings exposes native PWA installation where the browser supports it and platform-specific manual instructions otherwise. Google Calendar remains authoritative for events whenever Supabase is configured.

## Planning documents

- [Milestones 1–2 implementation and validation handoff](docs/milestones-1-2.md)
- [Product requirements](docs/requirements.md)
- [Technical approach](docs/technical-approach.md)
- [Google authentication and Calendar setup](docs/google-calendar-setup.md)
- [Google Maps Platform setup](docs/google-maps-setup.md)
- [Picture mode removal and deployment cleanup](docs/photos-removal.md)
- [Push notification setup](docs/push-notifications.md)
- [Vercel deployment](docs/vercel-deployment.md)

## Working assumptions

- The primary wall device is a 14-inch Android tablet mounted in portrait orientation in the kitchen; the UI must also support landscape orientation.
- The application is an installable responsive web app rather than a native Android app.
- The wall display and personal devices share one household data set.
- The first release should be useful without AI, smart-home integration, or native mobile apps.

## Repository layout

This is a pnpm workspace with Turborepo, one Supabase backend, and one Vercel project per app:

| Path | What it is |
|---|---|
| `apps/planner` | The Homebase planner: Today board, calendar, tasks, shopping, reminders, settings. |
| `apps/recipes` | Homebase Recipes, optional: the household's meal-prep recipes; sends ingredients to the planner's shopping list. |
| `packages/core` | Supabase client setup and the shopping helpers both apps use (categories, auto-categorising, ingredient-line parsing). |
| `packages/ui` | Design tokens, base and component styles, and dialog helpers, so the apps look like one product. |
| `supabase` | The shared database migrations, database tests, and Edge Functions. |

Packages are used straight from their TypeScript source; there is no package build step. Apps sign in with the same Google account and work on the same household, and Row Level Security keeps households apart.

## Development

Docker is the only required development runtime. Node, pnpm, `node_modules`, and the pnpm package store live inside Docker; the host contains source files and the lockfile only.

Start the development server:

```sh
docker compose up --build
```

Then open the planner at <http://localhost:5173> and Recipes at <http://localhost:5174>. Without Supabase values both run as local demos.

Copy `.env.example` to `.env` and fill in the browser-safe Supabase values to enable authentication. Add the public VAPID key to enable the push-notification control. Keep Google Maps, Google OAuth, and VAPID private keys in Supabase Edge Function secrets, never in a `VITE_` variable. See the [Calendar integration guide](docs/google-calendar-setup.md), [Maps setup guide](docs/google-maps-setup.md), and [push setup guide](docs/push-notifications.md).

The same gitignored `.env` can hold the CLI-only `SUPABASE_PROJECT_REF`, `SUPABASE_ACCESS_TOKEN`, and `SUPABASE_DB_PASSWORD` values. They are read only by the update script and are not exposed to Vite. Deploy every local Edge Function with:

```powershell
.\scripts\update-supabase.ps1
```

To apply pending database migrations before deploying all functions:

```powershell
.\scripts\update-supabase.ps1 -IncludeDatabase
```

Households get recipes by subscribing to the curated **recipe sets** in the Meals tab or the Recipes app (see `docs/meal-plan.md`). The following command publishes the sets from `packages/core/src/recipes` to the database. It uses the same `.env` credentials. Recipes newly added to a set are copied to every subscribed household. Add `-- --dry-run` first to see what would change. Apply the database migrations before the first publish.

```powershell
pnpm recipes:publish
```

A set only one household may see (say, from a cookbook you own) goes in the gitignored `private/recipe-sets/`; the script header describes the format.

Run validation inside the container:

```sh
docker compose run --rm web pnpm lint
docker compose run --rm web pnpm typecheck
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
