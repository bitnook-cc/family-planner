begin;
create extension if not exists pgtap with schema extensions;
select plan(26);

insert into auth.users (id, email, raw_user_meta_data)
values ('10000000-0000-4000-8000-000000000031', 'sets-a@homebase.test', '{"full_name":"Sets A"}'),
       ('10000000-0000-4000-8000-000000000032', 'sets-b@homebase.test', '{"full_name":"Sets B"}');
select set_config('test.household_a', (select household_id::text from public.household_members where user_id = '10000000-0000-4000-8000-000000000031'), true);
select set_config('test.household_b', (select household_id::text from public.household_members where user_id = '10000000-0000-4000-8000-000000000032'), true);

-- Published by us (as the database owner).
insert into public.recipe_catalogue (slug, title, servings, ingredients, tags) values
  ('one-pot-chilli', 'One-pot chilli', 4, '[{"name":"beans","quantity":400,"unit":"g"}]', '{one-pot,dinner,legumes}'),
  ('lemon-orzo', 'Lemon orzo', 4, '[{"name":"orzo","quantity":300,"unit":"g"}]', '{one-pot,dinner,vegetarian}'),
  ('sheet-pan-fish', 'Sheet pan fish', 2, '[{"name":"salmon","quantity":2}]', '{one-pan,dinner,fish}');
insert into public.recipe_sets (id, title) values ('one-pot', 'One pot and one pan');
insert into public.recipe_set_items (set_id, recipe_slug, position) values ('one-pot', 'one-pot-chilli', 1), ('one-pot', 'lemon-orzo', 2);

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000031', true);
set local role authenticated;

select is((select count(*)::integer from public.recipe_sets), 1, 'Anyone signed in can browse the sets');
select throws_ok(
  $test$insert into public.recipe_catalogue (slug, title) values ('sneaky', 'Sneaky')$test$,
  '42501', null, 'The apps cannot change the catalogue');

-- Household A already has the chilli from before sets existed.
insert into public.recipes (household_id, title, created_by)
values (current_setting('test.household_a')::uuid, 'one-pot CHILLI', '10000000-0000-4000-8000-000000000031');

select is(public.subscribe_recipe_set(current_setting('test.household_a')::uuid, 'one-pot'), 1, 'Subscribing copies the recipes the household lacks');
select is((select count(*)::integer from public.recipes), 2, 'A recipe with the same title is linked, not copied again');
select is((select catalogue_slug from public.recipes where title = 'one-pot CHILLI'), 'one-pot-chilli', 'The existing recipe now belongs to the set');
select is(public.subscribe_recipe_set(current_setting('test.household_a')::uuid, 'one-pot'), 0, 'Subscribing again adds nothing');
select throws_ok(
  $test$select public.subscribe_recipe_set(current_setting('test.household_b')::uuid, 'one-pot')$test$,
  '42501', null, 'Cannot subscribe another household');

-- The household edits a copy and deletes another.
update public.recipes set servings = 6 where catalogue_slug = 'one-pot-chilli';
delete from public.recipes where catalogue_slug = 'lemon-orzo';

-- We add a recipe to the set later.
reset role;
insert into public.recipe_set_items (set_id, recipe_slug, position) values ('one-pot', 'sheet-pan-fish', 3);
set local role authenticated;

select is((select count(*)::integer from public.recipes where catalogue_slug = 'sheet-pan-fish'), 1, 'New recipes in a set reach subscribers automatically');
select is((select count(*)::integer from public.recipes where catalogue_slug = 'lemon-orzo'), 0, 'A deleted copy stays deleted');
select is((select servings from public.recipes where catalogue_slug = 'one-pot-chilli'), 6, 'Edits to a copy are kept');

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000032', true);
select is((select count(*)::integer from public.recipes), 0, 'Households that did not subscribe get nothing');
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000031', true);

-- Duplicates: two "Sheet pan fish", one planned for dinner.
insert into public.recipes (id, household_id, title, created_by)
values ('40000000-0000-4000-8000-000000000031', current_setting('test.household_a')::uuid, 'Sheet Pan Fish', '10000000-0000-4000-8000-000000000031');
insert into public.meal_plan_entries (household_id, day, meal, recipe_id, title, servings, created_by)
values (current_setting('test.household_a')::uuid, '2026-12-21', 'dinner', '40000000-0000-4000-8000-000000000031', 'Sheet Pan Fish', 2, '10000000-0000-4000-8000-000000000031');

select is(public.merge_duplicate_recipes(current_setting('test.household_a')::uuid), 1, 'Merging removes the duplicate');
select is(
  (select r.catalogue_slug from public.meal_plan_entries e join public.recipes r on r.id = e.recipe_id),
  'sheet-pan-fish', 'Meal plans point at the recipe that was kept');
select is((select count(*)::integer from public.recipe_catalogue_removals), 1, 'Merging does not count as deleting a set recipe');

-- Adding single recipes, without subscribing.
select set_config('test.orzo', public.add_catalogue_recipe(current_setting('test.household_a')::uuid, 'lemon-orzo')::text, true);
select is((select catalogue_slug from public.recipes where id = current_setting('test.orzo')::uuid), 'lemon-orzo', 'Adding one recipe brings a deleted copy back');
select is((select count(*)::integer from public.recipe_catalogue_removals), 0, 'It is no longer remembered as deleted');
select is(public.add_catalogue_recipe(current_setting('test.household_a')::uuid, 'lemon-orzo')::text, current_setting('test.orzo'), 'Adding it again returns the same recipe');
select is(
  public.add_catalogue_recipe(current_setting('test.household_a')::uuid, 'one-pot-chilli'),
  (select id from public.recipes where title = 'one-pot CHILLI'), 'A recipe already in the library is returned, not copied');
select throws_ok(
  $test$select public.add_catalogue_recipe(current_setting('test.household_b')::uuid, 'lemon-orzo')$test$,
  '42501', null, 'Cannot add recipes to another household');

-- A private set belongs to household A alone.
reset role;
insert into public.recipe_catalogue (slug, title, private_to) values ('book-dal', 'Book dal', current_setting('test.household_a')::uuid);
insert into public.recipe_sets (id, title, private_to) values ('our-book', 'Our cookbook', current_setting('test.household_a')::uuid);
insert into public.recipe_set_items (set_id, recipe_slug) values ('our-book', 'book-dal');
-- Even a subscription that should not exist gets nothing.
insert into public.recipe_set_subscriptions (household_id, set_id, created_by)
values (current_setting('test.household_b')::uuid, 'our-book', '10000000-0000-4000-8000-000000000032');
select public.sync_recipe_sets(null);
select is((select count(*)::integer from public.recipes where household_id = current_setting('test.household_b')::uuid), 0, 'Private recipes are never copied to another household');
delete from public.recipe_set_subscriptions where set_id = 'our-book';

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000032', true);
set local role authenticated;
select is(
  (select count(*)::integer from public.recipe_sets where id = 'our-book')
  + (select count(*)::integer from public.recipe_catalogue where slug = 'book-dal')
  + (select count(*)::integer from public.recipe_set_items where set_id = 'our-book'), 0, 'Other households cannot see a private set, its recipes or its items');
select throws_ok(
  $test$select public.subscribe_recipe_set(current_setting('test.household_b')::uuid, 'our-book')$test$,
  'P0002', null, 'Other households cannot subscribe to a private set');
select throws_ok(
  $test$select public.add_catalogue_recipe(current_setting('test.household_b')::uuid, 'book-dal')$test$,
  'P0002', null, 'Other households cannot add a private recipe');
select is((select count(*)::integer from public.recipe_sets where id = 'one-pot'), 1, 'Shared sets stay visible to everyone');

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000031', true);
select is((select count(*)::integer from public.recipe_set_items where set_id = 'our-book'), 1, 'The household sees its private set');
select is(public.subscribe_recipe_set(current_setting('test.household_a')::uuid, 'our-book'), 1, 'The household can subscribe to its private set');

reset role;
select * from finish();
rollback;
