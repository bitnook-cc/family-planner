-- Retire picture mode without rewriting migrations already applied by deployments.
-- These tables contain connection credentials/state only, not Google photo files.
-- Deliberately avoid CASCADE: unexpected dependencies must be reviewed.
drop function if exists public.claim_photo_attempt(uuid, uuid, uuid, uuid);
drop table if exists public.google_photos_oauth_attempts;
drop table if exists public.google_photos_oauth_states;
drop table if exists public.google_photos_connections;
