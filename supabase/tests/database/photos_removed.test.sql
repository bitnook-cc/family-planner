begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

select ok(to_regclass('public.google_photos_connections') is null, 'Photos credentials table removed');
select ok(to_regclass('public.google_photos_oauth_attempts') is null, 'Photos device authorization table removed');
select ok(to_regclass('public.google_photos_oauth_states') is null, 'Legacy Photos web authorization table absent');
select ok(to_regprocedure('public.claim_photo_attempt(uuid,uuid,uuid,uuid)') is null, 'Photos claim function removed');
select ok(to_regclass('public.google_calendar_connections') is not null, 'Calendar connections preserved');

select * from finish();
rollback;
