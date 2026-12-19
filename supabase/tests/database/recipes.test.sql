begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email, raw_user_meta_data)
values ('10000000-0000-4000-8000-000000000021', 'cook-a@homebase.test', '{"full_name":"Cook A"}'),
       ('10000000-0000-4000-8000-000000000022', 'cook-b@homebase.test', '{"full_name":"Cook B"}');
select set_config('test.household_a', (select household_id::text from public.household_members where user_id = '10000000-0000-4000-8000-000000000021'), true);
select set_config('test.household_b', (select household_id::text from public.household_members where user_id = '10000000-0000-4000-8000-000000000022'), true);
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000021', true);
set local role authenticated;

insert into public.recipes (id, household_id, title, servings, freezer_friendly, ingredients, created_by)
values ('40000000-0000-4000-8000-000000000001', current_setting('test.household_a')::uuid, 'Beef ragu', 6, true,
  '[{"name":"beef mince","quantity":500,"unit":"g"},{"name":"onion","quantity":1,"note":"diced"},{"name":"salt"}]',
  '10000000-0000-4000-8000-000000000021');
select is((select jsonb_array_length(ingredients) from public.recipes), 3, 'A member saves a recipe with its ingredients');

select throws_ok(
  $test$insert into public.recipes (household_id, title, ingredients, created_by) values (current_setting('test.household_a')::uuid, 'Bad', '[{"name":""}]', '10000000-0000-4000-8000-000000000021')$test$,
  '23514', null, 'An ingredient needs a name');
select throws_ok(
  $test$insert into public.recipes (household_id, title, ingredients, created_by) values (current_setting('test.household_a')::uuid, 'Bad', '[{"name":"egg","quantity":-1}]', '10000000-0000-4000-8000-000000000021')$test$,
  '23514', null, 'Quantities must be positive');
select throws_ok(
  $test$insert into public.recipes (household_id, title, photo_url, created_by) values (current_setting('test.household_a')::uuid, 'Bad', 'javascript:alert(1)', '10000000-0000-4000-8000-000000000021')$test$,
  '23514', null, 'A photo must be an https link');
select throws_ok(
  $test$insert into public.recipes (household_id, title, created_by) values (current_setting('test.household_b')::uuid, 'Intruder', '10000000-0000-4000-8000-000000000021')$test$,
  '42501', null, 'Cannot add a recipe to another household');

update public.recipes set servings = 8 where id = '40000000-0000-4000-8000-000000000001';
select is((select servings from public.recipes), 8, 'Members can edit their recipes');

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000022', true);
select is((select count(*)::integer from public.recipes), 0, 'Another household cannot read the recipes');
delete from public.recipes where id = '40000000-0000-4000-8000-000000000001';
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000021', true);
select is((select count(*)::integer from public.recipes), 1, 'Another household cannot delete them either');

reset role;
select * from finish();
rollback;
