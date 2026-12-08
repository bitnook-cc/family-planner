begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email, raw_user_meta_data)
values ('10000000-0000-4000-8000-000000000011', 'shop-a@homebase.test', '{"full_name":"Shopper A"}'),
       ('10000000-0000-4000-8000-000000000012', 'shop-b@homebase.test', '{"full_name":"Shopper B"}');
select set_config('test.household_a', (select household_id::text from public.household_members where user_id = '10000000-0000-4000-8000-000000000011'), true);
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000011', true);
set local role authenticated;

insert into public.shopping_items (id, household_id, title, category, created_by)
values ('30000000-0000-4000-8000-000000000001', current_setting('test.household_a')::uuid, '  Oat   Milk ', 'Dairy', '10000000-0000-4000-8000-000000000011');
select throws_ok(
  $test$insert into public.shopping_items (id, household_id, title, created_by) values ('30000000-0000-4000-8000-000000000001', current_setting('test.household_a')::uuid, 'Oat milk', '10000000-0000-4000-8000-000000000011')$test$,
  '23505', null, 'Replaying a client-generated item id is rejected as a duplicate, not duplicated');

update public.shopping_items set completed_at = '2026-12-08T09:00:00Z', completed_by = '10000000-0000-4000-8000-000000000011'
where id = '30000000-0000-4000-8000-000000000001';
select is((select times_bought from public.shopping_item_history where normalized_name = 'oat milk'), 1, 'Ticking an item records it in household history');
select is((select display_name from public.shopping_item_history where normalized_name = 'oat milk'), 'Oat   Milk', 'History keeps the display name');

update public.shopping_items set completed_at = '2026-12-08T09:00:00Z' where id = '30000000-0000-4000-8000-000000000001';
select is((select times_bought from public.shopping_item_history where normalized_name = 'oat milk'), 1, 'Re-sending the same completion does not double count');

update public.shopping_items set completed_at = null, completed_by = null where id = '30000000-0000-4000-8000-000000000001';
update public.shopping_items set completed_at = '2026-12-09T09:00:00Z' where id = '30000000-0000-4000-8000-000000000001';
select is((select times_bought from public.shopping_item_history where normalized_name = 'oat milk'), 2, 'Buying again increments the count');

update public.shopping_items set category = 'Drinks' where id = '30000000-0000-4000-8000-000000000001';
select is((select category from public.shopping_item_history where normalized_name = 'oat milk'), 'Drinks', 'A corrected category is remembered');

select throws_ok(
  $test$insert into public.shopping_item_history (household_id, normalized_name, display_name) values (current_setting('test.household_a')::uuid, 'x', 'x')$test$,
  '42501', null, 'Clients cannot write history directly');

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000012', true);
select is((select count(*)::integer from public.shopping_item_history), 0, 'Another household cannot read the history');
select is((select count(*)::integer from public.shopping_items), 0, 'Another household cannot read the items');

reset role;
select * from finish();
rollback;
