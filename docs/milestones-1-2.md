# Milestones 1 and 2 — implementation handoff

> Historical snapshot: picture mode and Google Photos were removed on 9 September 2026. Photos findings below describe the earlier implementation, not current functionality. See [removal and deployment notes](photos-removal.md).

Update: [9 September validation](validation-2026-09-09.md) records completed local checks across milestones 1–3 and the remaining live acceptance gates. The deferred status below describes the original handoff.

This document describes the milestones 1–2 implementation. Runtime, browser, and disposable-database validation were deferred at the user's request; none of the tests below should be treated as passed. Nothing has been deployed by this work.

## Reliability changes

- Account-scoped cached authentication/household/calendar setup enables offline bootstrap. Switching accounts remounts household state. Task and reminder writes surface failures; ordinary offline writes are blocked, while reminder acknowledgements retain their local retry queue.
- Shopping suggestions are household-scoped, remain capped at 500 entries, and do not import another household's legacy global history. Settings can clear cached records and suggestions while preserving login, PIN, and pending acknowledgements.
- Next up uses a live clock and prioritizes timed events; task previews prioritize incomplete work. Household timezone and week-start preferences govern calendar navigation and event entry. Overlapping timed events occupy separate lanes.
- Reminder records and assignments save in one transaction. Task/reminder creation uses stable operation identifiers to recover lost responses. Completing a task group uses one bulk database statement.
- Due notifications use effective leaf/subtask assignments, recheck recipient/schedule/completion before delivery, and record successes per subscription so retrying a failed device does not resend to already-recorded successful devices. An external push accepted immediately before a receipt write fails can still be delivered twice; this is not an exactly-once guarantee.
- Photos uses the corrected Ambient media endpoint, paginated batches, encrypted authorization checkpoints, attempt leases, recoverable device creation, and household-bound expiring image tokens. The TV/limited-input OAuth client remains in use. Live Google approval/album selection still needs verification.

## Calendar workflow

- Settings manages a collection of selected sources independently of the default writable destination. Read-only school calendars can be combined with a writable family calendar.
- Each adult manages their own connection. Disconnecting removes their sources, not another adult's credentials. A source's credential owner must remain an adult in the household.
- Source profile mappings and matched attendee emails provide display assignments when an event has no explicit Homebase assignment. An explicit empty assignment means household-wide.
- Events expose details, editing, profile reassignment, deletion, inclusive multi-day all-day entry, timed events spanning dates, and simple daily/weekdays/weekly/monthly recurrence. Recurring events explicitly distinguish an occurrence from the entire series. Complex Google recurrence is preserved and should be edited in Google.
- Calendar/source IDs, original instance identity, and etags survive the replica. Writes send If-Match and notify existing Google guests. Unsupported attributes are preserved through PATCH. Google event creation has a stable ID for retries.
- Five-minute full-window synchronization remains the small-household baseline. Confirmed external deletions clean local colour overrides; absence from a date window alone does not imply deletion. Source changes invalidate the replica's source signature.
- Google sharing is an explicit Settings link and guidance, not automatic ACL management. Displaying a source in Homebase does not grant access in the Google Calendar application.

## Release sequence

1. When validation resumes, run lint, unit tests, build, browser smoke tests, and the SQL tests against a disposable Supabase database. CI defines these jobs; Playwright runs in a Debian container because the development image is Alpine.
2. Apply these migrations in order using the existing deployment workflow, after reviewing them and testing locally:
   - `20260906090000_reliability_calendar_sources.sql`
   - `20260906100000_task_notification_routing.sql`
   - `20260906110000_task_assignment_changes.sql`
3. Deploy `google-calendar` and `push-notifications`, then deploy the matching frontend. The new frontend depends on the new RPCs and source table. No new provider secrets are introduced.
4. Use two unrelated households and two adults in one household to verify authentication, private caches, source connections, and notification recipients. Keep production data intact; database tests run inside rollback transactions in the disposable database only.

## Required live acceptance checks

- Reload offline after a successful login/sync; inspect Home, calendar, tasks, shopping, reminders, and recovery after reconnecting. Verify a device with no cache stops loading and explains the missing offline data.
- Combine writable and read-only calendars, map profiles, disconnect only one adult, and confirm external edits/deletions reconcile. Create/edit/delete a multi-day event and a single recurring occurrence; edit a series; provoke an etag conflict.
- Verify household midnight, Sunday/Monday weeks, a DST gap/repeated hour, and selectable overlapping events on phone and portrait/landscape wall viewports.
- Assign a root and an explicitly assigned subtask; complete before delivery; disable one device; simulate one successful and one failed push delivery. Confirm notifications on a real installed phone PWA. Watch delivery depends on the phone platform's notification mirroring.
- Photos was subsequently removed from scope; see [removal notes](photos-removal.md).

The new automated suites cover timezone conversion, overlap layout, cache isolation, Google request shapes/retry recovery, event identity/assignment precedence, basic browser navigation/layout, RLS isolation, reminder transaction rollback, idempotent creation, and leaf notification routing. They are authored, not executed in this session. Broader invitation/account lifecycle, adaptive dashboard behavior, and release operations remain later milestones.
