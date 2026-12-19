begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, email, raw_user_meta_data)
values ('10000000-0000-4000-8000-000000000031', 'planner-a@homebase.test', '{"full_name":"Planner A"}'),
       ('10000000-0000-4000-8000-000000000032', 'planner-b@homebase.test', '{"full_name":"Planner B"}');
select set_config('test.household_a', (select household_id::text from public.household_members where user_id = '10000000-0000-4000-8000-000000000031'), true);
select set_config('test.household_b', (select household_id::text from public.household_members where user_id = '10000000-0000-4000-8000-000000000032'), true);

-- A recipe in each household.
insert into public.recipes (id, household_id, title, created_by)
values ('41000000-0000-4000-8000-000000000001', current_setting('test.household_a')::uuid, 'Beef ragu', '10000000-0000-4000-8000-000000000031'),
       ('41000000-0000-4000-8000-000000000002', current_setting('test.household_b')::uuid, 'Other ragu', '10000000-0000-4000-8000-000000000032');

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000031', true);
set local role authenticated;

insert into public.meal_plan_entries (id, household_id, day, meal, recipe_id, title, servings, created_by)
values ('42000000-0000-4000-8000-000000000001', current_setting('test.household_a')::uuid, '2026-12-21', 'dinner',
  '41000000-0000-4000-8000-000000000001', 'Beef ragu', 6, '10000000-0000-4000-8000-000000000031');
insert into public.meal_plan_entries (household_id, day, meal, title, created_by)
values (current_setting('test.household_a')::uuid, '2026-12-22', 'lunch', 'Leftovers', '10000000-0000-4000-8000-000000000031');
select is((select count(*)::integer from public.meal_plan_entries), 2, 'A member plans a recipe and a free-text meal');

select throws_ok(
  $test$insert into public.meal_plan_entries (household_id, day, meal, title, created_by) values (current_setting('test.household_a')::uuid, '2026-12-22', 'brunch', 'Pancakes', '10000000-0000-4000-8000-000000000031')$test$,
  '23514', null, 'Only breakfast, lunch, dinner or snack');
select throws_ok(
  $test$insert into public.meal_plan_entries (household_id, day, meal, recipe_id, title, created_by) values (current_setting('test.household_a')::uuid, '2026-12-22', 'dinner', '41000000-0000-4000-8000-000000000002', 'Not ours', '10000000-0000-4000-8000-000000000031')$test$,
  '23503', null, 'Cannot plan another household''s recipe');
select throws_ok(
  $test$insert into public.meal_plan_entries (household_id, day, meal, title, created_by) values (current_setting('test.household_b')::uuid, '2026-12-22', 'dinner', 'Intruder', '10000000-0000-4000-8000-000000000031')$test$,
  '42501', null, 'Cannot plan meals for another household');

delete from public.recipes where id = '41000000-0000-4000-8000-000000000001';
select is(
  (select recipe_id from public.meal_plan_entries where id = '42000000-0000-4000-8000-000000000001'), null,
  'Deleting a recipe keeps the planned meal and clears the link');

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000032', true);
select is((select count(*)::integer from public.meal_plan_entries), 0, 'Another household cannot see the plan');
delete from public.meal_plan_entries;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000031', true);
select is((select count(*)::integer from public.meal_plan_entries), 2, 'Another household cannot remove planned meals');

reset role;
select * from finish();
rollback;
