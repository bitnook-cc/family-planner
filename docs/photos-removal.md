# Picture mode removed — 9 September 2026

Picture mode is out of scope for now. The app no longer has a photo slideshow,
idle photo takeover, Photos settings, OAuth polling, album selection, image proxy,
or a Google Photos integration. No Picker replacement has been added. Household
profile avatars, Calendar sign-in, and wall-display wake-lock controls are unchanged.

The former implementation can be recovered from Git history. Older reviews and
validation reports are historical snapshots. The Ambient setup guide was removed:
it omitted Google's mandatory partner-program acceptance requirement
([official requirement](https://developers.google.com/photos/partner-program/overview#ambient-api)).

## Hosted cleanup is separate from the Git push

Deleting function source from Git does not delete an already-deployed Supabase
function. After the updated frontend is deployed:

1. Delete the deployed **google-photos** Edge Function in Supabase. Old tabs must
   reload the updated app; their removed photo controls will no longer work.
2. Apply migration **20260909090000_remove_google_photos.sql** using the normal
   database update workflow. It removes only Photos connection/authorization tables
   and the attempt-claim function. It deletes stored encrypted Photos credentials and
   setup state; it does not delete Google photos/albums or change Calendar data.
   Recovery of these records would require a database backup; reconnecting would
   require reintroducing the feature.
3. Remove the **GOOGLE_PHOTOS_CLIENT_ID** and **GOOGLE_PHOTOS_CLIENT_SECRET**
   Supabase secrets and any corresponding entries in your private local environment.
   Keep the shared Google token encryption key and Calendar OAuth credentials.
4. If desired, revoke the Photos-only authorization in your Google Account. Do not
   revoke Homebase's shared Calendar sign-in grant or delete shared OAuth clients.

No hosted database cleanup, function deletion, Google permission revocation, or
secret removal is performed by committing/pushing this revision. Existing browser
picture-mode preferences are inert and no longer read. No Google photo files were
stored in the database by this integration.

## Validation of the removal

- Frozen-lockfile installs passed in both application and browser-test containers;
  the Photos-only QR dependency was removed without updating other dependencies.
- All 86 remaining unit/component tests and all 32 browser checks passed. Settings
  tests verify the photo controls are absent, including with old enabled preferences
  and the former manual-start event present.
- Lint had no errors (one pre-existing Fast Refresh warning); TypeScript, production
  PWA build, and the three remaining Calendar/push/Routes Deno checks passed.
- The cleanup migration applied to the disposable database that already contained
  all 15 preceding migrations. All 29 rollback-based SQL assertions passed,
  including five new checks for Photos removal and Calendar preservation.
- Temporary validation services were stopped. Hosted Supabase was not changed.
