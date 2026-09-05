begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, email, raw_user_meta_data)
values ('30000000-0000-4000-8000-000000000001', 'routing@homebase.test', '{"full_name":"Routing adult"}');
select set_config('request.jwt.claim.sub', '30000000-0000-4000-8000-000000000001', true);
select set_config('test.household', (select household_id::text from public.household_members where user_id = auth.uid()), true);
select set_config('test.adult', (select id::text from public.profiles where linked_user_id = auth.uid()), true);
insert into public.profiles (id, household_id, kind, name, colour)
values ('30000000-0000-4000-8000-000000000002', current_setting('test.household')::uuid, 'child', 'Child', '#705a9f');

select set_config('test.root', public.create_task_command(
  current_setting('test.household')::uuid, gen_random_uuid(), 'Morning routine', '', current_date, '00:00', 'daily',
  array[current_setting('test.adult')::uuid],
  '[{"title":"Inherited leaf","assignmentMode":"inherit"},
    {"title":"Child leaf","assignmentMode":"explicit","profileIds":["30000000-0000-4000-8000-000000000002"]},
    {"title":"Shared leaf","assignmentMode":"household"}]'::jsonb
)::text, true);

select is((select count(*)::integer from public.task_notification_targets where task_id = current_setting('test.root')::uuid), 0, 'Compound roots do not generate due notifications');
select is((select recipient_user_id from public.task_notification_targets where title = 'Inherited leaf'), auth.uid(), 'An inherited leaf targets the root-assigned adult');
select is((select recipient_user_id from public.task_notification_targets where title = 'Child leaf'), auth.uid(), 'An unlinked child assignment falls back to household adults');
select ok((select household_wide from public.task_notification_targets where title = 'Shared leaf'), 'A shared leaf uses the household notification preference');

insert into public.push_notification_outbox (household_id, recipient_user_id, task_id, kind, occurrence_date, title, body, target_url, dedupe_key)
select household_id, recipient_user_id, task_id, 'task_due', (now() at time zone h.timezone)::date,
  'Due', target.title, '/tasks', 'routing-test'
from public.task_notification_targets target join public.households h on h.id = target.household_id
where target.title = 'Inherited leaf';
insert into public.task_completions (household_id, task_id, occurrence_date, completed_by)
select household_id, task_id, occurrence_date, recipient_user_id from public.push_notification_outbox where dedupe_key = 'routing-test';
select ok(not public.push_message_is_current((select id from public.push_notification_outbox where dedupe_key = 'routing-test')), 'Completing the leaf invalidates a queued due notification');

select * from finish();
rollback;
