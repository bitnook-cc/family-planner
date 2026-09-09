# Milestone 3 — adaptive wall experience

> Historical snapshot: picture mode and Google Photos were removed on 9 September 2026. Photos findings below describe the earlier implementation, not current functionality. See [removal and deployment notes](photos-removal.md).

Update: local build, unit/browser/SQL checks and UX follow-up have now run. See [9 September validation](validation-2026-09-09.md) for results and the remaining live-provider/device gates. The original handoff follows.

Implemented locally; not deployed. Docker validation remains deferred. The dependency-free Routes adapter smoke check passed using the existing Node 24 runtime, with mocked fetch and no provider calls. Unit, build, lint, browser, SQL, real-device, and real-provider checks have not run in this session.

## Included

- Stable morning/noon/evening dashboard emphasis in household time, an overdue count, tomorrow's calendar preview and fresh recurring-task count. Cards keep their positions rather than moving around during use.
- Global Quick add for tasks/routines, shopping, reminders and events, without changing tabs. Task search covers titles, notes and subtasks; status and effective-assignee filters preserve whole-routine context. Upcoming includes future unfinished one-off tasks and recurring schedules in the next seven days; routine checkboxes still represent the current occurrence, not future completion.
- Optional traffic-aware driving estimates from the saved household coordinates to Google Calendar event locations. Leave-by time subtracts the drive estimate and configurable arrival buffer. The dashboard shows three estimates and links to Google Maps for verification. Stale estimates are labelled, expired estimates hidden.
- A separate, default-off time-to-leave push preference per subscribed device. Household-wide events notify opted-in adults; assigned adults receive their own events; child/unlinked profile assignments fall back to opted-in household adults. Existing per-device delivery receipts prevent resending recorded successes. Schedule, membership, recipients and freshness are checked before delivery.
- Device-local wall mode, larger touch targets, optional fullscreen, supported screen wake lock with visibility reacquisition and an explicit retry/fallback status. No forced orientation and no promise of OS-level kiosk control.
- Shared portalled modal focus trapping/restoration, inert background content, busy-close protection, reminder-alert priority, and picture-mode suppression while an editor is open. Extra end-of-page clearance accommodates Quick add above the fixed bottom navigation.

## Enable travel after validation

1. Apply prior milestone migrations, then `20260907090000_adaptive_wall_travel.sql` in a disposable database and run its SQL tests. Review/test before applying to production; this migration does not wipe existing tasks.
2. Enable Routes API in the Google Cloud project and allow it in the API restrictions for the existing **server-side** `GOOGLE_MAPS_API_KEY` (alongside Places API (New)). Do not expose the key via a `VITE_` variable. Review provider quotas, billing and data-storage terms separately.
3. Store that key and optional `GOOGLE_ROUTES_DAILY_LIMIT` in Supabase Edge Function secrets. The default is 100 attempted requests per UTC day across the entire deployment, with a hard application maximum of 10,000. This is a workload guard, not a free-tier or zero-cost guarantee. Failed requests also consume the application budget.
4. Run the existing `scripts/update-supabase.ps1 -IncludeDatabase` workflow only when ready to deploy. It discovers all functions, including new `google-routes` and updated `push-notifications`. A local `.env` alone does not provision Edge Function secrets. Deploy the matching frontend after the backend.
5. Select a real departure address in household location settings, then enable Travel and leave-by times and choose the buffer. Weather and travel currently share that location.
6. Separately enable time-to-leave notifications on each phone/browser. Keep the existing once-per-minute push Cron running for delivery when clients are closed. Follow `docs/push-notifications.md`; no additional Cron is required. Verify actual arrival on the phone and watch instead of assuming subscription success proves delivery.

## Intentional beta limits

- Driving only, from home; not from current phone position or the preceding event. No transit, walking, traffic prediction for a future departure, or multi-stop routing. Google calculates traffic for a departure now, so leave-by is an approximation.
- At most six future timed, located events per household within the next six hours; all-day events and already-started events are excluded. UI shows the first three. Large households or long-distance trips need broader scheduling before relying on this feature.
- Route estimates expire after ten minutes. Calendar/assignment verification is throttled to once per two minutes, and notifications require verification within three minutes. Failures invalidate notifications and surface a dashboard message. Small event changes between verifications can still race delivery.
- Scheduled dispatch processes two least-recently-checked opted-in households per invocation. This bounds beta work but does not establish public-scale or exactly-on-time delivery. Global quota contention, upstream latency and Cron failures can prevent reminders; Google Maps remains the fallback.
- Travel records are service-only, household-authorized through the function, and retain temporary event titles/locations. Cron removes plans more than an hour after the event and budget rows after thirty days. Provider policy/privacy review remains a release gate.
- Wake lock requires a supported secure visible page, can be revoked by the device, and cannot prevent process suspension, battery exhaustion or display burn-in.

## Validation still required

Run container lint, unit tests, production build, Playwright and disposable Supabase SQL tests using the existing CI workflow. New coverage includes planning/filter helpers, Routes request/error contracts, leave-time consent/freshness/budget SQL cases, and capture/focus/navigation browser tests. See `ux-audit-2026-09-06.md` for device acceptance scenarios.

References: [Google Routes computeRoutes](https://developers.google.com/maps/documentation/routes/reference/rest/v2/TopLevel/computeRoutes), [Screen Wake Lock API](https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API).
