# Validation and UX follow-up — 9 September 2026

> Historical snapshot: picture mode and Google Photos were removed on 9 September 2026. Photos findings below describe the earlier implementation, not current functionality. See [removal and deployment notes](photos-removal.md).

Milestones 1–3 now have local runtime evidence. This pass used Docker containers, an isolated Supabase database and a demo-mode production PWA. No host dependencies were installed, no production migrations or functions were deployed, and no live Google records or notification subscriptions were changed.

## Results

| Check | Result |
| --- | --- |
| Locked dependency installation and application container build | Passed |
| TypeScript + Vite production/PWA build | Passed |
| ESLint | No errors; one existing Fast Refresh warning in `src/main.tsx` |
| Unit/component tests | 92 tests across 33 files passed |
| Playwright | 32 checks passed across phone, 320px narrow phone, portrait wall and landscape wall configurations |
| Edge Function Deno checks | Calendar, Photos, push and Routes passed |
| Fresh database migrations | All 15 migration files applied, in order, to isolated Supabase Postgres 17 |
| SQL assertions | 24 pgTAP assertions passed: household isolation (8), task routing (5), travel notifications (11) |
| Visual review | Mobile dashboard, bottom clearance and settings navigation inspected in the in-app browser; desktop dashboard inspected too |

The browser suite exercises the built PWA rather than Vite's development server. A first attempt against the dev server stalled during cold dependency scanning on the Windows-mounted workspace; later tests worked. Production-preview tests avoid that tooling-dependent startup path and exercise the actual service worker. A reusable browser image keeps browser dependencies in Docker.

The database was created with `tests/disposable/supabase/config.toml`, project ID `homebase-validation`, and port 54482. It was never linked to a hosted project. Migrations were applied through `psql -v ON_ERROR_STOP=1 -1` per file; the pgTAP files ran in rollback transactions. The image does not include `pg_prove`, so pgTAP TAP output was inspected directly: all assertions reported `ok`, with matching plans and no failures. This establishes fresh-install/sequential migration behavior, not an upgrade against a copy of production data or a backup/restore exercise.

## Corrections and UX changes

- Calendar tests now include router context. Calendar disconnection assertions match the current safety wording. Completion tests verify tasks move out of Open into Completed and expose the correct “Mark incomplete” action.
- A Photos test returned a new household object on every render, repeatedly restarting its effects. Its fixture now uses a stable household identity, making authorization resumption deterministic.
- Web Push has an explicit Deno type declaration. CI checks functions independently of the frontend package configuration instead of expecting a populated frontend `node_modules` directory.
- The visual audit reproduced Quick add covering the last shopping item at the bottom of Home on a phone. Padding is now inside the scrolling content on desktop, and the mobile end spacer includes both navigation and capture clearance. A browser test checks actual two-dimensional overlap, including side-navigation layouts.
- Both possible background scroll containers are locked while a modal is open. Tests cover focus trap/restore, nested alert priority until acknowledgement, and a short 667×375 viewport with Save reachable.
- Settings is grouped into Household, Connections and This device, with sticky jump navigation. Sections remain mounted, preserving in-progress forms and connection polling. Sign out is in Connections. An empty account heading in demo mode now says “Demo mode”. The 320px visual check also caught a wrapping navigation label; responsive type sizing keeps the labels on one line.
- New wake-lock tests simulate device release, visibility recovery, disabling wall mode and rejected wake requests. These are mocked lifecycle tests, not a claim that a particular tablet stays awake overnight.
- Travel SQL checks additionally cover disabled travel, removed membership, moved event start times, service-only table access and cancellation of queued notifications when a plan is removed.

## Re-run frontend checks (PowerShell, repository root)

```powershell
docker compose build web
docker compose run --rm web pnpm install --frozen-lockfile
docker compose run --rm web pnpm lint
docker compose run --rm web pnpm test
docker compose run --rm web pnpm build
docker build -f docker/Dockerfile.browser -t homebase-browser-tests:local .
docker run --rm -e CI=true -v "${PWD}:/workspace" -v homebase_validation_modules:/workspace/node_modules -w /workspace homebase-browser-tests:local sh -c 'pnpm install --frozen-lockfile && pnpm test:e2e'
docker run --rm -v "${PWD}/supabase/functions:/functions:ro" -w /functions denoland/deno:2.5.6 deno check google-calendar/index.ts push-notifications/index.ts google-routes/index.ts
```

The regular build uses the configured environment; Playwright explicitly blanks the Supabase configuration for its own build. Do not use the demo browser suite as proof of production login or provider integration. Keep CI's disposable `supabase db reset --local` workflow separate from any linked/hosted database; never substitute a production database URL for test execution.

## Remaining live acceptance gates

1. **Authenticated offline reload:** sign in to a staging household, sync real calendar/tasks/shopping, go offline, close/reopen the installed app, then reconnect. The browser test in this pass proves service-worker shell reload in demo mode, while account bootstrap is covered by component mocks only.
2. **Calendar interoperability:** exercise multiple writable/read-only calendars and densely overlapping events on the target device; verify create/edit/delete and recurring-instance/series behavior against Google, including a conflicting external edit.
3. **Google Photos:** removed from scope after this validation pass; see [removal notes](photos-removal.md).
4. **Phone/watch delivery:** verify VAPID configuration and Cron while all clients are closed; test assigned adult versus child fallback, preference revocation and stale/deleted/rescheduled events. Delivery receipts/SQL eligibility do not prove push-service acceptance or watch mirroring.
5. **Overnight wall trial:** powered target display, portrait/landscape, sleep/wake, network loss, midnight/DST changes, audible reminders, viewing-distance contrast and touch accuracy. Short simulated wake-lock tests cannot certify this.

Non-blocking engineering follow-ups: route-level bundle splitting (main JavaScript is approximately 662 kB before gzip), the PWA build dependency's deprecated `inlineDynamicImports` warning, and Windows dev-server cold-start/watch behavior. Avoid hiding these warnings by merely raising thresholds.

After the live gates, proceed to milestone 4 account lifecycle and release operations. These checks do not implement invitations for existing accounts, member removal/owner transfer UI, deployment health, provider release approval, pagination/retention or backup verification.
