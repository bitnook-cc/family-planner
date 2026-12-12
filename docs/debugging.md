# Debugging reload and refetch loops

Homebase has an opt-in debug mode for working out why the app reloads, refetches or sits on a loading screen.

## Turn it on

Open Homebase with `?debug=1` once, for example `https://homebase.example.com/?debug=1`. The setting is kept on that device until you open any page with `?debug=0`.

## What it records

While it is on, a small dark panel shows in the bottom-left corner. It lists:

- **Requests**: every call the app makes to Supabase. Each entry shows the method, the path, the edge-function action (such as `google-calendar [events]`), the status code and how long it took. Headers, tokens and request bodies are never recorded.
- **Page loads**: how many times this tab has loaded and whether a new service worker took over. A real reload loop shows up as "load #N this tab (M in the last minute)".
- **Screens**: which start-up screen is showing, for example `loading: household`, `loading: calendar status (loading)`, `loading: calendar events (loading)`, `calendar setup` or `app`.
- **Mounts**: each data provider mounting and unmounting. If the whole app keeps remounting, providers will show high `mounted (#N)` counts.
- **State changes**:
  - auth status and auth events (`SIGNED_IN`, `TOKEN_REFRESHED`, `SIGNED_OUT`)
  - household state
  - calendar status, its replica key and its errors
  - calendar sync state
- **Sync triggers**: the reason for each calendar sync and status refresh. Reasons include focus, visibility, online, the timer, a realtime signal, a replica-key mismatch and `ensureRange` with the caller.
- **Errors**: uncaught errors and unhandled promise rejections.

The panel's "Busiest in the last minute" list is the quickest way to find a loop: whatever repeats most sits at the top.

## Share a log

Use **Copy log** in the panel. In the browser console you can also run:

```js
homebaseDebug.summary()      // counts per event, last minute
homebaseDebug.summary(600000) // last 10 minutes
copy(homebaseDebug.dump())   // full JSON log (Chrome/Edge console helper)
homebaseDebug.clear()
```

The dump contains the user agent, the current path, page-load times and up to 1,000 recent entries. It contains no tokens or personal data beyond household and calendar IDs that appear in request paths.

## Server side

Edge-function errors are in the Supabase dashboard, under **Edge Functions → *function* → Logs**. Since the reconnect fix, an expired Google Calendar authorisation is logged as `Google token exchange failed (400: invalid_grant)` and returned to the app as a 409 asking the user to reconnect.
