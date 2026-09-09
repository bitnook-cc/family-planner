# Homebase project review — 5 September 2026

> Historical snapshot: picture mode and Google Photos were removed on 9 September 2026. Photos findings below describe the earlier implementation, not current functionality. See [removal and deployment notes](photos-removal.md).

## Assessment and scope

Homebase has a substantial working application behind it: authenticated households, a live Google Calendar, unified tasks/routines, shopping, weather, reminders, Web Push infrastructure, and an installable PWA. The next milestone should be a reliable household beta, followed by the remaining calendar and dashboard capabilities. A stack rewrite is not warranted by this review.

This review compares the current working tree with `docs/requirements.md`, `docs/technical-approach.md`, and the decisions in the project conversation. It includes frontend providers and views, integration adapters, Edge Functions, SQL migrations, deployment configuration, and test inventory. It is a static code review, not a live production audit or exhaustive security certification.

HEAD is `9ee7918` (`fix: restore Google Photos device OAuth`). Six tracked files and one new Photos test already had uncommitted changes before the review. Those changes add authorization resumption, retries, and a settings QR fallback. Findings below include that working tree; their presence locally does not establish what Vercel is serving.

The review attempted the existing Docker test, lint, and build commands. All were blocked before execution because Docker's Linux engine pipe was unavailable. The previous development session reported 65 passing tests; that is historical evidence, not a fresh result. There are currently 23 test files. Production OAuth settings, deployed function versions, Cron health, subscriptions, backups, and real phone/watch delivery were not inspected in this review.

## Feature coverage

| Area | Implemented | Remaining work or qualification |
| --- | --- | --- |
| Accounts and households | Google login; one household per account; tenant-scoped schema and RLS; profiles; invitations; promotion preserves the profile ID | Invitations join users only on initial signup. No invitation email delivery, existing-account join flow, member removal/leave flow, or owner transfer UI. |
| Settings | Optional device-local PIN; account controls; calendar connection/reconnection/removal; profile editing; location; audio test; install and push preferences | No household timezone or week-start controls. Household name is not editable through the UI. PIN is intentionally a convenience lock. |
| Calendar display | Day/member columns, combined Household view, week/month views, multi-day segments, full-size identities, local colour overrides | One default writable calendar supplies events. No simultaneous selected-calendar aggregation, read-only feed selection, calendar/profile mapping, or attendee-derived assignments. |
| Calendar writes | Create a basic event in the default calendar with location and profile IDs | No in-app event editing/deletion/reassignment, alternative destination calendar, recurring-event authoring, or multi-day authoring. Event details UI is primarily a colour dialog and a Google Calendar link. |
| Calendar sync | Starts above routes, rolling 92-day window, five-minute refresh, focus/connectivity refresh, IndexedDB ranges | Browser-driven full-window fetches. No server event projection, incremental tokens, watches, watch renewal, or permanent-deletion cleanup for colour overrides. |
| Tasks and routines | One task hierarchy; ordered subtasks; inherited/household/explicit assignments; simple recurrence; occurrence completions; editing/deletion; Realtime | Offline write/error handling, effective-assignment push routing, and history-preservation edge cases need work. No history UI, search, or focused person/date/completion filters. History UI and richer recurrence were deferred. |
| Shopping | Persisted shared list; categories; quantities/units/notes; edit/delete/complete; immediate typeahead add; 500 remembered products; cache | History is browser-global rather than household-scoped. Server list reads and retention need a growth strategy. |
| Weather | Places-based location; server provider adapter; current/high-low/hourly/outlook data; cache and stale state | Forecast insight is not integrated with actual pickup events. No server forecast cache to share work across devices. |
| Reminders | Recurrence, assignments, fullscreen alerts, repeated sound, synchronized acknowledgement, pending offline acknowledgements | Definition and assignment writes are separate transactions. Pending acknowledgement retry/reconnect/concurrency cases need tests. No background reminder push; background push currently concerns tasks. |
| Push | Per-device opt-in/preferences; service worker; assignment/due outbox; delivery retries; endpoint cleanup; task deep links | Cron requires separate deployment configuration. Routine subtask routing and retry deduplication need corrections. No travel notifications without travel calculations. |
| Dashboard | Prominent time/weather, next event, today's schedule, task and shopping previews | No actual time-of-day prioritization or tomorrow schedule preview; Next up clock and ranking defects. |
| Quick capture | Individual feature add controls | No global Event/Task/Shopping capture action or remembered capture defaults. |
| Picture mode | Idle trigger, slide timing, source filter, clock/date, immediate dismissal, authenticated image proxy | Media URL defect; OAuth completion is not proven; pagination and failure recovery incomplete. See detailed findings. |
| Wall/PWA | Responsive layouts, manifest/icons, service worker, installation UI, fixed navigation clearance | No dedicated wall route, wake lock, or in-app kiosk power controls. Target-device performance, orientation, accessibility and long-running behavior need browser/device validation. |

## Priority findings

### 1. Photos media requests have a deterministically wrong path

`supabase/functions/_shared/googlePhotos.ts:110` prefixes paths with `https://photosambient.googleapis.com/v1`. `listAmbientMediaItems` constructs a URL whose pathname already contains `/v1/mediaItems` and passes it into that helper at line 166. The resulting endpoint is `/v1/v1/mediaItems`.

This blocks media listing even if authorization succeeds. It is separate from the earlier "Connect Google Photos" symptom, which occurs before image listing. The correct endpoint and pagination parameters are documented in [Google's mediaItems.list reference](https://developers.google.com/photos/ambient/reference/rest/v1/mediaItems/list).

The adapter requests 100 items but does not accept a page token, and the Edge Function discards `nextPageToken`. An explicitly selected large album cannot be fully traversed. Add a contract test for the actual outgoing URL and pagination, then test real authorization through first image and an extended slideshow.

### 2. OAuth recovery remains incomplete

The pending-authorization changes address losing frontend state, but do not prove the earlier failure was caused by a reload. The prior database observation showed a pending attempt and no completed connection; it did not identify the failed step.

In `supabase/functions/google-photos/index.ts:238`, token exchange succeeds before device creation, account lookup, encryption, and connection persistence. Failure in any later step leaves no durable completed-token checkpoint. A retry starts from token polling again. Poll timing is also read and updated without an atomic claim, leaving concurrent clients able to race.

Model authorization as recoverable stages, preserve encrypted progress, claim work atomically, and return safe stage-specific errors. Test denied/expired consent, transient errors, multiple tabs, reload after approval, and failure after token issuance. Keep the current client while diagnosing; another OAuth-client experiment should not substitute for locating the failed step.

### 3. Cached data cannot reliably support an offline cold start

`HouseholdProvider.tsx` loads membership/profiles from Supabase without a persisted bootstrap fallback. `GoogleCalendarProvider.tsx` similarly fetches connection/default-calendar status from the network. `CalendarSetupBoundary.tsx` gates the application on those results. Therefore reopening an already-used PWA offline can show setup/error UI before feature caches are accessible.

Persist a minimal account-scoped household bootstrap and selected-calendar metadata. Hydrate cached views first, validate the session/membership when online, and distinguish unconfigured, offline, and revoked-access states. Test a true reload with networking disabled, including tasks and shopping routes. Do not allow stale cached membership to authorize server writes.

### 4. Calendar overlaps and time semantics need correction

`CalendarEventBlock` computes only top and height. In `src/styles.css:1523`, every block has the same left/right bounds. Two overlapping events in one member/day column therefore cover each other instead of occupying collision lanes. This is particularly visible in the combined Household and week views.

Calendar dates/ranges and event input conversions use browser-local `Date`, while event labels use the household timezone. `CreateEventDialog` converts a selected local time using `new Date(...).toISOString()`. A phone outside the household timezone can create an event at a different household time than intended. New households default to Australia/Sydney and the UI cannot change it.

Use explicit household-local date/time helpers throughout, expose timezone/week-start settings, and add overlap layout. Test concurrent events, local midnight, exclusive all-day end dates, travel across timezones, and both daylight-saving transitions. The current calendar tests cover useful multi-day cases but do not establish these behaviors.

### 5. Next up and task previews can hide the most useful information

`src/App.tsx:379` stores `now` once without updating it. Countdown and expired-event selection therefore remain tied to page entry even when other providers cause rerenders. All-day events also sort before timed events, potentially occupying Next up all day.

Today's task preview takes the first four scheduled tasks in creation order, including completed tasks. This can hide an overdue unfinished task behind old completed ones. Use a live shared clock and explicit ranking: relevant ongoing/upcoming timed event, incomplete overdue/due tasks, then lower-priority context. Keep all-day context visible separately. Add tomorrow preview and morning/afternoon/evening emphasis after ranking is correct.

### 6. Task push routing has not fully followed the hierarchy refactor

`enqueue_due_task_notifications` in `20260829170000_unified_tasks.sql:538` starts with root tasks. Recipient routing later joins only the root's profile assignments. It checks child completion but does not route by each incomplete child's effective assignment.

Example: a household routine contains an incomplete subtask explicitly assigned to Alex. Alex opts into assigned-task alerts but not household-task alerts. The current due notification is treated as a household root notification and may never reach Alex.

Assignment deduplication uses only task ID and recipient ID (`:508`), so assigning a task back to the same person later is suppressed while the existing outbox row remains. Delivery state is per message/recipient, not per subscription: if one phone succeeds and another device fails, retry sends to both again. Define effective-leaf routing, assignment-change identity, and per-device delivery tracking; revalidate completion and assignment before sending delayed messages.

### 7. Local shopping history crosses household boundaries on a shared browser

`src/lib/shoppingHistory.ts:1` uses one global storage key. `AuthProvider.signOut` removes push registration but does not clear that history. A different household signing into the same browser can see previous product names and notes in typeahead.

This is a device-cache isolation issue, not evidence of a database RLS bypass. Namespace history by household/account, provide a clear-local-data action, and specify logout handling for other household caches and photo preferences. Keep the 500-item limit and device-local behavior.

### 8. Write/reconnect behavior is inconsistent

Shopping exposes an online write guard. Tasks do not: task completion updates local state optimistically and handlers commonly discard the promise without showing a mutation error. Task refresh listens to Realtime but lacks focus/online reconciliation; a missed update during disconnection can remain stale.

Reminder create/update commits the definition and replaces assignments in subsequent requests (`src/integrations/reminders.ts`). An assignment error can leave a partial save even though the UI reports failure. Retrying creation can duplicate the reminder. Task and Google event creation also lack caller-provided operation IDs, so response loss followed by a user retry can duplicate successful writes.

Standardize mutation pending/error/rollback handling and reconnect refresh. Make reminder definition/assignment writes transactional and give important create operations stable retry identities. Test pending acknowledgement flush while another acknowledgement is being added; the current mutable pending array deserves a concurrency regression test.

## Public-release and engineering gaps

The schema has meaningful tenant protection: household-scoped RLS, composite foreign keys for task/profile relationships, server membership checks, restricted credential tables, encrypted Google tokens, and one-time OAuth state. Preserve this structure. There are no database integration tests demonstrating that two households cannot read/write each other's records or call privileged functions against each other.

Invitations currently represent permission to join on first signup; creating one does not send mail. An already registered user has already acquired a household and cannot accept into another through the existing trigger. Promotion currently turns the linked profile into an adult account. That matches the present adult-account model but is not a restricted child-login implementation.

Before public release, add membership/account lifecycle operations, cache cleanup, deletion/export decisions, actionable integration diagnostics, and deployment health checks. Test migration application from an empty disposable database and upgrade from the preceding release. The destructive task migration was explicitly authorized; it should not be generalized into a production migration practice.

Data fetching currently loads whole task/assignment lists and all reminder acknowledgements without pagination. Retained completion/history data and shopping records will grow. Add bounded queries, pagination or archival where appropriate, and avoid silently relying on server response limits. Introduce shared server caching and request limits for weather/Places/Photos as usage grows; one Photos device resource currently serves the entire household, so several screens share its API budget.

Verify live Cron and delivery while all clients are closed. The repository documents Cron setup but does not automatically provision it or surface its health. Google requires review before a public Ambient application launch ([configuration guide](https://developers.google.com/photos/ambient/guides/configure-your-app)). Revisit the weather deployment before commercial release: Open-Meteo distinguishes its free non-commercial service from commercial subscription access ([pricing](https://open-meteo.com/en/pricing)).

The actual stack is React/Vite/TypeScript, React Router, Supabase, custom providers, CSS, and Workbox. TanStack Query, Tailwind, date-fns, Zod, generated database types, Playwright, and CI were proposed but are not present as implemented tooling. Their absence is not itself a product defect. Update the architecture document to distinguish decisions from proposals. Consolidate repeated fetching and date logic, introduce generated schema types and external-input validation, and consider a query library when addressing that repetition.

`App.tsx` contains dashboard, task, shopping, and editor code in roughly 1,090 lines; styles are concentrated in a large global stylesheet. Split along feature boundaries while touching those areas. There is no need for microservices, a native rewrite, or a different database.

The test suite emphasizes domain/component checks with mocks. No Playwright critical-path suite, SQL/RLS suite, or CI workflow is present. OAuth completion, push delivery, offline boot, mixed-timezone behavior, and long-running wall use need integration/device evidence. Accessibility also has concrete gaps against the spec: completion buttons are 44px rather than the requested 48px, some actions are 38px, and custom modal dialogs lack a consistent focus trap/restore/Escape implementation. Measure contrast and legibility on the actual display rather than assuming CSS responsiveness proves them.

## Proposed sequence and completion criteria

### Phase 1 — Make existing features dependable

1. Review the pending Photos changes; fix the media URL and establish recoverable OAuth completion and pagination.
2. Fix offline bootstrap, Next up clock/ranking, household-timezone handling, and overlapping-event lanes.
3. Correct effective-subtask push routing and delivery retries; make task/reminder write failures visible and reminder saves atomic.
4. Isolate local shopping history and define cache cleanup on account changes.
5. Add regression tests alongside those fixes, plus a minimal browser and SQL/RLS suite and CI. Run migrations against a disposable database.

Completion: offline reload displays cached household data; time advances without navigation; simultaneous events remain selectable; a subtask-assigned adult receives the correct background push; Photos reaches and sustains a slideshow; two households remain isolated in API, SQL, and same-browser tests.

### Phase 2 — Complete the calendar workflow

1. Separate a selected source-calendar collection from the default writable destination.
2. Add read-only source selection, profile mapping, attendee-derived display, and independent connected-account management.
3. Add event details, editing/reassignment, multi-day creation, and clear recurring-instance versus series operations; explicitly decide whether in-app deletion is required for this milestone.
4. Preserve source/instance/version identity, reconcile deletions, and clean overrides. Add incremental/server sync when required by multi-calendar load; five-minute full-window polling is a reasonable small-household starting point.
5. Offer explicit Google sharing setup if adults need access outside Homebase; access through Homebase's shared backend connection is not a Google Calendar ACL grant.

Completion: combine a writable family calendar with a read-only school calendar; map members; edit a supported event and verify it in Google; external edits/deletions reconcile without losing local overrides on surviving events.

### Phase 3 — Deliver the adaptive wall experience

1. Add stable time-of-day emphasis and tomorrow preview.
2. Add global quick capture and useful task filters.
3. Implement traffic-aware Routes estimates and leave-by times using the existing household/event locations, then add leave-time push as a separate notification category.
4. Add an explicit wall mode and supported wake behavior; finish orientation, safe-area, touch-target, focus, and long-running display validation.

Completion: the wall answers what is next, what is overdue, when to leave, and what tomorrow needs, without navigating between tabs.

### Phase 4 — Prepare for unrelated households

Complete invitation/account lifecycle, deployment diagnostics, provider review/licensing, operational alerts, retention/pagination, backup/restore verification, and a staged rollout. Validate with two unrelated households before broader access. This phase does not require multi-household membership per user.

Keep meal planning, rewards, OCR, voice/AI capture, smart-home integration, native apps, richer recurrence and completion-history browsing deferred unless actual use changes their priority. They were intentionally excluded or postponed; they should not displace reliability work.

Recommended immediate milestone: Phase 1, with offline startup and the Photos failure path addressed first, and targeted regression checks delivered with each correction.
