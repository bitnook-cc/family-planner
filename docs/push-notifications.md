# Push notification setup

Homebase uses standards-based Web Push. Each adult explicitly enables each phone, tablet, or browser from **Settings → Phone and watch notifications**. Task assignment and due-task candidates are written to a durable, deduplicated Supabase outbox and delivered by the `push-notifications` Edge Function.

## 1. Generate one VAPID key pair

Run the generator inside the project container:

```powershell
docker compose run --rm web pnpm push:vapid
```

Keep the pair for the lifetime of the deployment. Replacing it invalidates existing browser subscriptions.

- Put the public key in local `.env` as `VITE_WEB_PUSH_PUBLIC_KEY`.
- Add the same public key to Vercel as `VITE_WEB_PUSH_PUBLIC_KEY`.
- Add `WEB_PUSH_VAPID_PUBLIC_KEY`, `WEB_PUSH_VAPID_PRIVATE_KEY`, and `WEB_PUSH_VAPID_SUBJECT` to Supabase Edge Function secrets. The subject must be a contact URI such as `mailto:admin@example.com` or the production HTTPS URL.

The private key belongs only in Supabase. Never use a `VITE_` prefix for it.

## 2. Deploy the backend

Apply the push tables, task transaction functions, outbox functions, and Edge Function:

```powershell
.\scripts\update-supabase.ps1 -IncludeDatabase
```

The Edge Function has gateway JWT verification disabled because it accepts both browser user sessions and scheduled service calls. It verifies the user or Supabase secret key itself before doing any work. Subscription endpoint key material is inaccessible to browser database clients.

The deploy also includes the `push-action` Edge Function, which handles notification buttons (see [Notification actions](#notification-actions)). Both functions are listed in `supabase/config.toml` with gateway JWT verification turned off:

```toml
[functions.push-notifications]
verify_jwt = false

[functions.push-action]
verify_jwt = false
```

If you deploy functions by hand rather than with the script, deploy `push-action` with `--no-verify-jwt` too, or the gateway rejects every button press from the service worker.

## 3. Schedule background delivery

Foreground Homebase clients request an outbox dispatch at startup, once per minute, and after focus or connectivity returns. For reliable delivery while every Homebase client is closed, schedule the Edge Function once per minute with Supabase Cron.

Enable the Cron, `pg_cron`, `pg_net`, and Vault integrations in Supabase, then store the project URL and a Supabase secret key in Vault. The secret key is a backend credential from **Project Settings → API Keys**, not the personal access token used by the CLI.

The following SQL shows the complete schedule. Replace the two placeholder values before running it in the Supabase SQL editor:

```sql
select vault.create_secret(
  'https://your-project-ref.supabase.co',
  'homebase_project_url'
);

select vault.create_secret(
  'sb_secret_your-secret-key',
  'homebase_secret_key'
);

select cron.schedule(
  'homebase-push-dispatch',
  '* * * * *',
  $$
  select net.http_post(
    url := (
      select decrypted_secret
      from vault.decrypted_secrets
      where name = 'homebase_project_url'
    ) || '/functions/v1/push-notifications',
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
    body := '{"action":"dispatch"}'::jsonb
  );
  $$
);
```

Use `select * from cron.job;` to confirm that exactly one `homebase-push-dispatch` job exists.

## 4. Enable and test a device

1. Deploy or restart Homebase after setting `VITE_WEB_PUSH_PUBLIC_KEY`.
2. Sign in on the receiving adult's phone and open Settings.
3. Enable phone and watch notifications and leave task assignments selected.
4. From a different adult account, assign a task to the receiver's linked profile.
5. Close Homebase on the receiving phone and confirm the notification arrives and opens `/tasks`.
6. Give a task a due date and time a few minutes ahead and confirm the scheduled notification.

On iPhone and iPad (iOS 16.4 or later), install Homebase to the Home Screen and open that installed app before enabling notifications. In a Safari tab, Settings shows these steps in place of the enable button. A paired Apple Watch can mirror the phone notification according to Apple's notification routing. Wear OS similarly bridges phone notifications unless its system settings disable that app. Homebase does not need or create a separate watch subscription.

Child profiles without linked accounts currently route their task notifications to every adult account in the household. Once promoted to an account, the profile routes to that linked account instead. Unassigned tasks notify only devices that opt into the household-task category.

System Focus, Do Not Disturb, browser permissions, and watch settings remain authoritative. Web Push cannot force a notification sound to repeat in the background; Homebase's repeating acknowledged alarm remains an in-app reminder feature.

## Notification actions

Task notifications carry buttons that work without opening Homebase:

| Notification | Buttons |
| --- | --- |
| Task due (assigned or household) | **Done**, **Snooze 10 min** |
| New task assignment | **Done**, only when the task is due today in the household's time zone |
| Time to leave, or a task with subtasks | None |

Android phones show the buttons, and Wear OS watches mirror them. Desktop Chrome and Edge show them too. iOS and macOS Safari do not support notification buttons, so a tap there opens the task as before. A plain tap on any notification still opens Homebase at the task.

### How it works

The service worker has no user session, so each notification carries its own credential.

1. When `push-notifications` delivers a task message, it calls `push_action_context(message_id)`. This returns the actionable task and the household's local date, or nothing if the task has subtasks.
2. If buttons apply, the function creates a random 256-bit token. It stores only the token's SHA-256 hash in `push_action_tokens`, together with the outbox message, task, occurrence date, recipient, allowed actions, and an expiry 48 hours later. The token goes into the push payload as `actionToken`. Expired tokens are removed on each dispatch.
3. When a button is pressed, the service worker closes the notification and posts `{ "token": "...", "action": "done" | "snooze" }` to `/functions/v1/push-action`.
4. `push-action` hashes the token and calls `apply_push_action(target_token_hash, requested_action)`:
   - **Done** inserts a `task_completions` row for that occurrence, with the recipient as `completed_by`, the same row the app writes when a task is ticked. It is idempotent, so the same notification on a second device can also be marked done.
   - **Snooze** works once per delivered notification. It copies the outbox row with a `:snooze:<ms>` dedupe-key suffix and sets `available_at` to 10 minutes later. The existing claim function already waits for `available_at`. `push_message_is_current` still discards the copy if the task is completed or rescheduled in the meantime. The copy uses the original notification tag, and it gets a fresh token, so it can be snoozed again.
5. If the request fails, for example when the token has expired, the phone is offline, or the task was deleted, the service worker shows a small "Couldn't update — open Homebase" notification that opens the task.

`push_action_tokens` has row-level security enabled. Browser roles have no grants on it, and its functions are executable only by `service_role`. The migration is `supabase/migrations/20261208120000_push_actions.sql`.

Due-task messages for tasks with an alert (outbox column `alert = true`) are shown with `requireInteraction`, a distinct `alert:` tag, `renotify`, and a stronger vibration pattern.

### Test the buttons

1. On an Android phone with notifications enabled, give yourself a task due a minute from now.
2. When it arrives, press **Snooze 10 min**. The notification closes and comes back about 10 minutes later.
3. Press **Done**. The notification closes, and the task shows as done in Homebase on every device.

## References

- [Supabase: schedule Edge Functions](https://supabase.com/docs/guides/functions/schedule-functions)
- [Supabase: Edge Function secrets](https://supabase.com/docs/guides/functions/secrets)
- [WebKit: Web Push for Home Screen web apps](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)
- [Apple: notification routing on Apple Watch](https://support.apple.com/en-au/108369)
- [Android: bridge notifications to Wear OS](https://developer.android.com/training/wearables/notifications/bridger)
