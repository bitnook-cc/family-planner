begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, email, raw_user_meta_data)
values ('10000000-0000-4000-8000-000000000011', 'mirror-a@homebase.test', '{"full_name":"Mirror A"}'),
       ('10000000-0000-4000-8000-000000000012', 'mirror-b@homebase.test', '{"full_name":"Mirror B"}');
select set_config('test.household_a', (select household_id::text from public.household_members where user_id = '10000000-0000-4000-8000-000000000011'), true);
select set_config('test.household_b', (select household_id::text from public.household_members where user_id = '10000000-0000-4000-8000-000000000012'), true);
insert into public.calendar_sync_signals (household_id) values
  (current_setting('test.household_a')::uuid), (current_setting('test.household_b')::uuid);

select ok(not has_table_privilege('authenticated', 'public.google_calendar_watch_channels', 'select'), 'Browsers cannot read push channel tokens');
select ok(not has_table_privilege('authenticated', 'public.task_calendar_mirrors', 'select'), 'Browsers cannot read task mirror state');
select ok(not has_table_privilege('authenticated', 'public.calendar_sync_signals', 'insert'), 'Browsers cannot forge sync signals');
select ok(exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'calendar_sync_signals'), 'Sync signals are published to Realtime');
select is((select column_default from information_schema.columns where table_schema = 'public' and table_name = 'household_calendar_settings' and column_name = 'mirror_tasks'), 'false', 'Task mirroring is opt-in');

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000011', true);
set local role authenticated;
select is((select count(*)::integer from public.calendar_sync_signals), 1, 'Members see only their own sync signal');
select is((select household_id::text from public.calendar_sync_signals), current_setting('test.household_a'), 'The visible signal is their household');

reset role;
select * from finish();
rollback;
