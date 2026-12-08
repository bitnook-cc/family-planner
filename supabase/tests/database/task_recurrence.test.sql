begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

insert into auth.users (id, email, raw_user_meta_data)
values ('40000000-0000-4000-8000-000000000001', 'recurrence@homebase.test', '{"full_name":"Recurrence adult"}');
select set_config('request.jwt.claim.sub', '40000000-0000-4000-8000-000000000001', true);
select set_config('test.household', (select household_id::text from public.household_members where user_id = auth.uid()), true);
select set_config('test.adult', (select id::text from public.profiles where linked_user_id = auth.uid()), true);
insert into public.profiles (id, household_id, kind, name, colour, created_at)
values ('40000000-0000-4000-8000-000000000002', current_setting('test.household')::uuid, 'child', 'Second', '#705a9f', now() + interval '1 minute'),
       ('40000000-0000-4000-8000-000000000003', current_setting('test.household')::uuid, 'child', 'Third', '#9f5a70', now() + interval '2 minutes');

-- Pure schedule rules (mirrors src/features/responsibilities/recurrence.test.ts).
select ok(public.task_scheduled_on('weekly', '{1,3,5}', 'date', null, '2026-12-07', null, '2026-12-09'), 'Weekly repeats on chosen weekdays');
select ok(not public.task_scheduled_on('weekly', '{1,3,5}', 'date', null, '2026-12-07', null, '2026-12-08'), 'Weekly skips other weekdays');
select ok(not public.task_scheduled_on('fortnightly', '{1,5}', 'date', null, '2026-12-09', null, '2026-12-18'), 'Fortnightly skips the off week');
select ok(public.task_scheduled_on('fortnightly', '{1,5}', 'date', null, '2026-12-09', null, '2026-12-21'), 'Fortnightly counts from the start week');
select ok(public.task_scheduled_on('monthly', null, 'date', null, '2027-01-31', null, '2027-02-28'), 'Monthly by date clamps to short months');
select ok(public.task_scheduled_on('monthly', null, 'weekday', null, '2026-12-08', null, '2027-01-12'), 'Monthly by weekday keeps the 2nd Tuesday');
select ok(public.task_scheduled_on('monthly', null, 'weekday', null, '2026-12-29', null, '2027-02-23'), 'A 5th weekday becomes the last one');
select ok(public.task_scheduled_on('after_completion', null, 'date', 3::smallint, '2026-12-08', '2026-12-10', '2026-12-13'), 'After-completion repeats N days after the last completion');

-- Save RPC stores and normalises the new fields.
select set_config('test.chore', public.create_task_command(
  current_setting('test.household')::uuid, gen_random_uuid(), 'Dishwasher', '', '2026-12-07', '07:30', 'weekly',
  array['40000000-0000-4000-8000-000000000003', current_setting('test.adult'), '40000000-0000-4000-8000-000000000002']::uuid[],
  '[]', '{1,3,5}', 'date', null, true, true)::text, true);
select is((select recurrence_weekdays from public.tasks where id = current_setting('test.chore')::uuid), '{1,3,5}'::smallint[], 'Weekly weekdays are saved');
select ok((select alert and rotate_assignees from public.tasks where id = current_setting('test.chore')::uuid), 'Alert and rotation are saved');
select throws_ok($test$select public.create_task_command(current_setting('test.household')::uuid, gen_random_uuid(), 'No interval', '', current_date, null, 'after_completion', '{}', '[]')$test$,
  '22023', 'Repeat-after-completion needs a number of days', 'After-completion requires an interval');

-- Rotation takes turns in profile order by occurrence index.
select is(public.task_rotation_profile(current_setting('test.chore')::uuid, '2026-12-07'), current_setting('test.adult')::uuid, 'First occurrence goes to the first profile');
select is(public.task_rotation_profile(current_setting('test.chore')::uuid, '2026-12-11'), '40000000-0000-4000-8000-000000000003'::uuid, 'Third occurrence goes to the third profile');
select is((select alert from public.task_notification_targets where task_id = current_setting('test.chore')::uuid limit 1), true, 'Notification targets carry the alert flag');

select lives_ok($test$select public.enqueue_due_task_notifications(current_setting('test.household')::uuid)$test$, 'Due notifications evaluate the new rules');
insert into public.push_notification_outbox (household_id, recipient_user_id, task_id, kind, occurrence_date, title, body, target_url, dedupe_key, alert)
values (current_setting('test.household')::uuid, auth.uid(), current_setting('test.chore')::uuid, 'task_due', current_date, 'Reminder', 'Dishwasher', '/tasks', 'recurrence-test', true);
select lives_ok($test$select public.push_message_is_current((select id from public.push_notification_outbox where dedupe_key = 'recurrence-test'))$test$, 'Current-message check evaluates rotation');

select * from finish();
rollback;
