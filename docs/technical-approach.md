# Technical approach (draft)

## Recommendation

Build a single TypeScript responsive PWA with a hosted Postgres backend. Start online-first with a resilient cached wall view, then add narrowly scoped offline writes only if real use shows they are needed.

## Proposed stack

### Client

- **React + TypeScript + Vite** for the application shell.
- **React Router** for wall, phone, calendar, and settings routes.
- Keep fixed app chrome outside the two-axis main-content scroller. Let wide calendar views overflow that single surface so headers and bodies remain naturally aligned, while horizontally pinning viewport-level page and view summaries. On mobile, use the app surface as the scroller so the full top header can move away and leave the compact calendar header sticky.
- Treat Calendar as the only horizontally scrollable route. Constrain Home and every other focused view to the visible scrollport, wrapping long account, profile, integration, task, routine, shopping, and reminder values instead of widening the page.
- Reserve shared bottom clearance for the fixed navigation, including device safe-area insets. Put that clearance inside the mobile scroll track so the final content on every route can move fully above the navigation bar.
- **TanStack Query** for server-state caching, retry, invalidation, and offline-aware network behaviour.
- **vite-plugin-pwa / Workbox** for the web manifest, installability, application-shell precaching, and runtime caching.
- Capture Chromium's one-use native install event at the application root and expose it in Settings; show Share-menu guidance on iOS/iPadOS where a programmatic prompt is unavailable.
- **Tailwind CSS with project-owned design tokens** for fast responsive layout work; use small accessible headless primitives only where they help.
- **date-fns** plus the browser `Intl` APIs for presentation. Keep recurrence and timezone rules in well-tested domain code rather than scattering date arithmetic through components.

### Backend

- **Supabase Postgres** as the system of record.
- **Supabase Auth** for adult accounts and household invitations.
- Use Google as the initial Supabase Auth provider. Keep a stable application profile separate from the auth identity so a child profile can later be linked to an account.
- Enforce one household membership per authenticated account. A fresh signup creates a household unless its verified email matches an active invitation, in which case the signup joins that household and optionally claims an existing profile.
- Put `household_id` on every tenant-owned record and verify the requested household against authenticated membership in both RLS policies and secret-bearing Edge Functions. Supporting many isolated households does not imply a household switcher.
- **Row Level Security** on every household-owned table.
- **Supabase Realtime** for quick propagation between phones and the wall display.
- **Supabase Storage** later for household photos and notice images.
- **Supabase Edge Functions** for Google OAuth callbacks, calendar webhooks, token refresh, OCR/AI calls, and operations that require secrets.
- **Supabase Cron** for calendar watch renewal, reconciliation, reminders, and recurrence maintenance.
- **Google Maps Routes API** for traffic-aware travel duration and calculated leave times.
- **Google Places API (New)** for event and household-location autocomplete and canonical coordinates.
- A server-side weather provider adapter backed initially by **Open-Meteo**, keeping provider-specific response shapes and future commercial-provider changes out of the client.

### Validation and data access

- Generate TypeScript database types from the Supabase schema.
- Use SQL migrations as the authoritative schema history.
- Use **Zod** at external boundaries such as forms, webhook payloads, and Edge Function inputs.
- Start with the Supabase client rather than adding a separate ORM or custom API server.

### Testing and quality

- **Vitest + Testing Library** for domain and component tests.
- **Playwright** for critical flows at phone viewports and the 14-inch tablet in both portrait and landscape orientations.
- Seeded household fixtures for deterministic screenshots and end-to-end tests.
- ESLint and Prettier initially; revisit only if they become a meaningful maintenance cost.
- CI should run type checking, linting, unit tests, production build, and a small critical-path browser suite.

### Deployment

- Static PWA hosting on Vercel or Cloudflare Pages; choose based on the account already in use.
- Hosted Supabase project for Postgres, Auth, Realtime, Storage, Cron, and Edge Functions.
- A preview deployment per pull request once CI is introduced.

## Why this shape

- Server rendering adds little value to a private authenticated kiosk application, so a Vite SPA is simpler than a full SSR framework.
- Supabase covers the early backend needs without committing the domain model to a proprietary document database.
- Postgres suits recurring schedules, household membership, reporting, and integration bookkeeping.
- A service worker plus persisted query cache is sufficient for a wall that must survive short outages; a full local-first sync engine would add substantial conflict complexity before the product needs it.
- A single application keeps wall and phone behaviour consistent while allowing layouts and navigation to diverge by route and viewport.

## Calendar integration boundary

Google Calendar synchronisation should be isolated behind an internal adapter from the start.

The adapter should:

- Keep OAuth refresh tokens server-side and encrypted at rest.
- Store external calendar and event identifiers.
- Use incremental reconciliation, not only webhook delivery.
- Treat webhook notifications as hints to sync because delivery is not guaranteed.
- Renew expiring watch channels with a scheduled job.
- Define ownership before enabling two-way writes to avoid event loops and surprise invitation emails.

MVP policy: Google Calendar is authoritative. Homebase maintains a normalized local projection, writes new or edited events through to a selected writable Google calendar, and refreshes its projection from Google. The product must respect access roles for primary, owned, shared, and subscribed calendars.

The client owns one household-scoped calendar replica provider above the route tree. Once login, household loading, and default-calendar discovery finish, it immediately synchronizes a rolling 92-day window without waiting for a calendar screen to mount. It stores successful range snapshots in IndexedDB, keeps up to four recently used windows for navigation, and all dashboard/calendar hooks filter this replica instead of fetching Google independently.

The active rolling window refreshes every five minutes and whenever the application regains focus, visibility, or connectivity. Calendar ranges outside the rolling window are fetched into the same replica on demand. Successful event creation and planner-colour changes explicitly refresh the active range. When synchronization fails, cached events stay visible with an offline/stale status; edits are never queued or presented as saved while offline. The initial full-range strategy respects the Edge Function's 93-day request limit and can later be replaced behind the provider with incremental sync tokens without changing UI consumers.

Each household stores one default writable Google Calendar ID. Event creation targets that calendar unless another writable calendar is explicitly selected.

Calendar onboarding lists the connected adult's existing writable calendars first. It also supports creating a secondary Google Calendar, recording the creating adult as its owner, and offering writer access to the other connected household adults. Calendar creation and ACL changes are explicit setup actions rather than hidden side effects of sign-in.

Profile assignment is distinct from Google Calendar attendance. For writable events, encode the stable profile IDs in a namespaced `extendedProperties.shared` value and mirror them into the local event projection. Shared extended properties are hidden application metadata supported by the Calendar API and remain associated with copies of the event. Do not add child profiles to `attendees`, because that field represents invitations to email accounts.

For read-only calendars, derive profile presentation from calendar-profile configuration and recognized adult attendee accounts. A separate local colour override may be stored against the household, source calendar ID, source event ID, and recurrence-instance identity. Label it as Homebase-only in the UI and retain it through event refreshes.

Event-colour precedence is:

1. Explicit local Homebase colour override.
2. The first assigned profile's colour.
3. Recognized Google attendee or calendar-to-profile mapping when those are implemented.
4. The neutral household colour.

When the source event is confirmed permanently deleted, delete its local override. A local override changes only planner presentation; it never modifies the source event's title, time, attendees, profile assignments, or other Google Calendar data.

Google sign-in and Google Calendar authorization should be treated as separate concerns even though both use the same Google identity. Calendar access requires explicit scopes and a server-held refresh token; signing into the application alone must not silently imply calendar access.

## Tasks and routines boundary

Task definitions, their ordered subtasks, assignments, and occurrence completion history belong in the application's Postgres database.

Model task recurrence as structured rules rather than pre-creating an unlimited series of task rows. The first implementation supports one-off, daily, weekdays, and weekly rules. Materialize completion rows only when somebody finishes an occurrence, using the household-local date as the occurrence key. This keeps a full completion trail without generating future task rows and leaves room for richer recurrence rules later.

Use one self-referencing `tasks` table. A row with no parent is a schedulable task definition. A row with `parent_task_id` is an ordered, actionable subtask and cannot itself have children. A root with children is rendered as a checklist; recurrence makes that checklist a routine. This is derived from structure, so the model does not store a redundant task `kind`.

Subtasks inherit the parent schedule and occurrence date. Their assignment mode is explicitly `inherit`, `household`, or `explicit`, because an empty profile list alone cannot distinguish an intentional household override from inheritance. Only standalone roots and leaf subtasks receive completion rows; compound parent completion is derived from its children. Each recurring household-local date reads a fresh set of completion rows, so unfinished state is never copied forward.

All task, assignment, and completion rows carry `household_id`. Composite foreign keys prevent cross-household parents and assignments, RLS limits reads and writes to members of that household, and Realtime invalidation keeps signed-in devices current. The client caches the latest snapshot for read-only use during short outages; offline edits remain out of scope.

Shopping items use the same household boundary. Each row stores its optional quantity, unit, category, and note plus completion metadata. Household members can add, edit, complete, reopen, and remove items; Postgres RLS prevents access outside the active household, and Realtime refreshes other signed-in devices. The most recent shopping snapshot is cached in IndexedDB for read-only offline viewing, while writes are disabled until connectivity returns.

Google Keep is not a suitable system of record: its public API is aimed at enterprise administration through Google Workspace domain-wide delegation, and it exposes create, get, list, and delete operations without a note-content update method. Google Tasks has a usable per-user API, but its collaboration model does not represent household profiles without Google accounts. A future opt-in personal Google Tasks sync can be considered separately.

## Travel-time boundary

- Keep the Google Maps API key in Supabase Edge Function secrets. The browser calls an authenticated household-scoped function and never receives the key.
- Pair debounced Places autocomplete requests with the selected Place Details request using one session token, then start a fresh token. Request only the prediction, formatted-address, and coordinate fields used by Homebase.
- Resolve the configured household location and Google Calendar event location to stable place identifiers where possible.
- Use Google Maps Routes API with a future departure time and traffic-aware routing.
- Cache estimates briefly to control cost, but refresh them as departure approaches.
- Apply a configurable preparation buffer to the route duration to produce **leave by**.
- Omit the estimate when a location cannot be resolved; never invent a destination.

## Offline boundary

Shopping typeahead history is intentionally device-local. Store a recency-ordered, case-insensitively deduplicated list of at most 500 completed product templates in local storage. Each template retains the name, category, unit, and note but not the quantity, which is typically specific to the current shop. Confirming a suggestion creates the item immediately with those remembered details. It is a convenience cache, not household data, and must never block the shopping workflow when storage is unavailable. Legacy name-only entries are upgraded in place with safe defaults.

Weather follows the same cached-read principle. A Supabase Edge Function is the only component that talks to the selected weather provider and normalizes current conditions, today's high/low, a short hourly forecast, a three-day outlook, and a small decision-oriented insight. Household location selection is handled separately by Google Places and stores the formatted address and coordinates consumed by the forecast adapter. The client stores the most recent normalized household forecast in IndexedDB, refreshes it every 15 minutes and on focus, visibility, or connectivity recovery, and displays provider attribution. The initial Open-Meteo free endpoint requires no browser key and is suitable for evaluation; provider licensing and a commercial endpoint must be revisited before a public commercial release.

### MVP

- Precache the application shell and fonts/icons required by the wall.
- When offline, show cached data with its last-updated time.
- Persist the most recent dashboard, events, weather, reminders, tasks, routines, and shopping list in durable browser storage.
- Disable writes while offline; never imply a write was saved when it was not.

### Later, if required

- Persist mutation intents with client-generated IDs.
- Make server commands idempotent.
- Define conflict rules per entity instead of using a blanket last-write-wins policy.

## In-app reminder boundary

Household reminders are first-class Homebase records rather than Google Calendar events or push messages. A reminder stores its household-local schedule, optional profile assignments, and a structured recurrence rule. One-off, daily, weekday, and weekly schedules use the household timezone, and acknowledgements are stored by reminder and occurrence date so recurring reminders start clean.

The client keeps a household reminder snapshot and listens for Realtime database changes. When an occurrence becomes due, the active Homebase client raises an alert dialog and uses the Web Audio API to repeat a short signal until acknowledgement. Acknowledgement is optimistic: it silences the current device immediately, persists a small pending acknowledgement locally if offline, and retries the database write when connectivity returns. Realtime then dismisses the alert on other active household devices.

Browsers require a user gesture before audio can start. Homebase attempts to unlock audio on the first pointer or keyboard interaction and presents a clear enable-sound action if it is still blocked. Settings also exposes a one-shot test tone that unlocks audio when possible without changing the device-local audible-alert preference. This design intentionally guarantees alerts only while the PWA is active; it does not claim background execution after the browser suspends or closes it.

## Push notification boundary

Push notifications use standards-based Web Push through the PWA's custom service worker.

- Keep per-device notification preferences and recipient routing separate from tasks and events.
- Model subscriptions per authenticated adult and per device; never treat an account as having one universal endpoint.
- Use standards-based Web Push through the existing PWA service worker.
- A task-and-assignment RPC commits atomically. Assignment triggers and a timezone-aware due-task function write deduplicated messages to a durable Postgres outbox.
- An authenticated Edge Function registers subscriptions and claims and delivers outbox records. Expired endpoints are deleted; transient delivery failures use bounded exponential retry.
- Adult profiles route to their linked account. Until a child profile is linked to an account, its task messages route to household adults. Unassigned tasks require an explicit per-device household-alert preference.
- Supabase Cron invokes delivery once per minute for background operation. Active clients also request delivery on startup, once per minute, and after focus or connectivity recovery.
- Do not duplicate ordinary Google Calendar reminders.
- Do not request browser notification permission until an adult deliberately enables notifications in settings.

VAPID credentials and the Cron job are deployment configuration, so a new environment remains visibly unconfigured until both are supplied. Permission is requested only after an adult taps the Settings control. Phone operating systems may mirror these notifications to Apple Watch or Wear OS; Homebase does not maintain separate watch endpoints.

## Suggested repository shape

```text
family-planner/
  src/
    app/              routing, providers, application shell
    features/         calendar, dashboard, tasks, shopping, weather, reminders
    domain/           framework-light domain types and rules
    components/       shared UI primitives
    integrations/     client-side integration adapters
  public/
  supabase/
    migrations/
    functions/
    seed.sql
  tests/
    e2e/
  docs/
```

Keep this as one package until there is a concrete second independently deployed application. Shared-package and monorepo machinery can wait.

## Deliberate non-choices for the first release

- No native Android or iOS application.
- No microservices.
- No custom GraphQL layer.
- No event-sourcing framework.
- No full local-first/CRDT engine.
- No LLM dependency in a core workflow.
- No Home Assistant dependency in the core product.
- No Google Keep dependency.

## First technical spikes

1. Render the dashboard at the actual tablet resolution and viewing distance in portrait and landscape, with portrait as the primary design target.
2. Verify PWA installation, wake/resume, fullscreen behaviour, and cache refresh on the target Android tablet.
3. Prototype household RLS policies before building feature tables broadly.
4. Import one Google calendar and prove idempotent reconciliation, deletion handling, and watch renewal.
5. Measure Realtime propagation from a phone action to the wall.
6. Validate Routes API cost and traffic-aware **leave by** accuracy for typical family journeys.
7. Validate Web Push delivery on the target Android device and one iOS Home Screen installation, including phone-to-watch mirroring and delayed Cron delivery.

## References

- [Vite getting started](https://vite.dev/guide/)
- [Vite PWA minimal requirements](https://vite-pwa-org.netlify.app/guide/pwa-minimal-requirements.html)
- [TanStack Query network modes](https://tanstack.com/query/latest/docs/framework/react/guides/network-mode)
- [Supabase platform documentation](https://supabase.com/docs)
- [Supabase Realtime database changes](https://supabase.com/docs/guides/realtime/subscribing-to-database-changes)
- [Supabase Cron](https://supabase.com/docs/guides/cron)
- [Google Calendar push notifications](https://developers.google.com/workspace/calendar/api/guides/push)
- [Google Calendar extended properties](https://developers.google.com/workspace/calendar/api/guides/extended-properties)
- [Google Keep API overview](https://developers.google.com/workspace/keep/api/guides)
- [Google Keep REST resources](https://developers.google.com/workspace/keep/api/reference/rest)
- [Google Tasks REST API](https://developers.google.com/workspace/tasks/reference/rest)
- [Google Maps Routes API](https://developers.google.com/maps/documentation/routes)
- [Google Maps traffic-aware routing](https://developers.google.com/maps/documentation/routes/config_trade_offs)
- [Google Places Autocomplete (New)](https://developers.google.com/maps/documentation/places/web-service/place-autocomplete)
- [Google Places session tokens](https://developers.google.com/maps/documentation/places/web-service/using-session-tokens)
- [Google Place Details (New)](https://developers.google.com/maps/documentation/places/web-service/place-details)
- [Open-Meteo forecast API](https://open-meteo.com/en/docs)
- [Open-Meteo pricing and licence guidance](https://open-meteo.com/en/pricing)
- [W3C Push API](https://www.w3.org/TR/push-api/)
- [Apple Web Push for web apps](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers)
