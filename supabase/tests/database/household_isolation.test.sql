begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email, raw_user_meta_data)
values ('10000000-0000-4000-8000-000000000001', 'a@homebase.test', '{"full_name":"Household A"}'),
       ('10000000-0000-4000-8000-000000000002', 'b@homebase.test', '{"full_name":"Household B"}');
select set_config('test.household_a', (select household_id::text from public.household_members where user_id = '10000000-0000-4000-8000-000000000001'), true);
select set_config('test.household_b', (select household_id::text from public.household_members where user_id = '10000000-0000-4000-8000-000000000002'), true);
select set_config('test.profile_b', (select id::text from public.profiles where linked_user_id = '10000000-0000-4000-8000-000000000002'), true);
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
set local role authenticated;

select is((select count(*)::integer from public.households), 1, 'RLS exposes only own household');
select is((select count(*)::integer from public.profiles), 1, 'RLS exposes only own profiles');
select public.create_task_command(current_setting('test.household_a')::uuid, '20000000-0000-4000-8000-000000000001', 'Retry-safe task', '', current_date, '08:00', 'none', '{}', '[]');
select public.create_task_command(current_setting('test.household_a')::uuid, '20000000-0000-4000-8000-000000000001', 'Retry-safe task', '', current_date, '08:00', 'none', '{}', '[]');
select is((select count(*)::integer from public.tasks), 1, 'Retrying creation does not duplicate a task');
select throws_ok($test$select public.create_task_command(current_setting('test.household_b')::uuid, gen_random_uuid(), 'Forbidden', '', current_date, '08:00', 'none', '{}', '[]')$test$, 'P0001', 'Household access required', 'Cannot create in another household');
select throws_ok($test$select public.create_task_command(current_setting('test.household_a')::uuid, gen_random_uuid(), 'Foreign assignment', '', current_date, '08:00', 'none', array[current_setting('test.profile_b')::uuid], '[]')$test$, '22023', 'A task profile is outside this household', 'Cannot assign another household profile');
select throws_ok($test$select public.create_task_command(current_setting('test.household_a')::uuid, gen_random_uuid(), 'Alerted foreign assignment', '', current_date, '08:00', 'daily', array[current_setting('test.profile_b')::uuid], '[]', null, 'date', null, true, false)$test$, '22023', 'A task profile is outside this household', 'Alerted tasks (former reminders) enforce household profiles');
select is((select count(*)::integer from public.tasks where title = 'Alerted foreign assignment'), 0, 'Failed alerted task save rolls back entirely');
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
select is((select count(*)::integer from public.tasks), 0, 'Another household cannot read the saved task');

reset role;
select * from finish();
rollback;
