-- Private recipe sets: a set (and its catalogue recipes) that only one household
-- can see, subscribe to or add from. For recipes that aren't ours to share, such
-- as ones from a cookbook the household owns.

alter table public.recipe_catalogue add column private_to uuid references public.households(id) on delete cascade;
alter table public.recipe_sets add column private_to uuid references public.households(id) on delete cascade;
comment on column public.recipe_catalogue.private_to is 'The only household that can see this recipe, or null for everyone.';
comment on column public.recipe_sets.private_to is 'The only household that can see this set, or null for everyone.';

drop policy "signed-in people can read the catalogue" on public.recipe_catalogue;
create policy "people can read shared and their own private catalogue recipes"
  on public.recipe_catalogue for select to authenticated
  using (private_to is null or public.is_household_member(private_to));
drop policy "signed-in people can read recipe sets" on public.recipe_sets;
create policy "people can read shared and their own private sets"
  on public.recipe_sets for select to authenticated
  using (private_to is null or public.is_household_member(private_to));
drop policy "signed-in people can read recipe set items" on public.recipe_set_items;
create policy "people can read the items of sets they can see"
  on public.recipe_set_items for select to authenticated
  using (exists (select 1 from public.recipe_sets s where s.id = set_id));

-- The functions below bypass row level security, so each checks private_to itself.
create or replace function public.sync_recipe_sets(p_household uuid default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  added integer;
begin
  -- Wanted: each household's subscribed catalogue recipes it hasn't removed.
  create temporary table wanted on commit drop as
  select distinct on (s.household_id, c.slug)
    s.household_id, s.created_by, c.*
  from public.recipe_set_subscriptions s
  join public.recipe_set_items i on i.set_id = s.set_id
  join public.recipe_catalogue c on c.slug = i.recipe_slug
  where (p_household is null or s.household_id = p_household)
    and (c.private_to is null or c.private_to = s.household_id)
    and not exists (select 1 from public.recipe_catalogue_removals r where r.household_id = s.household_id and r.recipe_slug = c.slug)
    and not exists (select 1 from public.recipes x where x.household_id = s.household_id and x.catalogue_slug = c.slug)
  order by s.household_id, c.slug, s.subscribed_at;

  -- A recipe the household already has under the same title (say, added as a
  -- starter before sets existed) is linked rather than copied again.
  update public.recipes r
  set catalogue_slug = w.slug
  from wanted w
  where r.household_id = w.household_id
    and r.catalogue_slug is null
    and lower(trim(r.title)) = lower(trim(w.title))
    and r.id = (
      select min(y.id::text)::uuid from public.recipes y
      where y.household_id = w.household_id and y.catalogue_slug is null and lower(trim(y.title)) = lower(trim(w.title))
    );

  insert into public.recipes (
    household_id, title, summary, servings, prep_minutes, cook_minutes, fridge_days, freezer_friendly,
    ingredients, method, tags, source_url, photo_url, created_by, catalogue_slug
  )
  select w.household_id, w.title, w.summary, w.servings, w.prep_minutes, w.cook_minutes, w.fridge_days, w.freezer_friendly,
    w.ingredients, w.method, w.tags, w.source_url, w.photo_url, w.created_by, w.slug
  from wanted w
  where not exists (select 1 from public.recipes x where x.household_id = w.household_id and x.catalogue_slug = w.slug);
  get diagnostics added = row_count;

  drop table wanted;
  return added;
end;
$$;

create or replace function public.subscribe_recipe_set(p_household uuid, p_set text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select auth.uid()) is null or not public.is_household_member(p_household) then
    raise exception 'Not a member of this household' using errcode = '42501';
  end if;
  if not exists (select 1 from public.recipe_sets where id = p_set and (private_to is null or private_to = p_household)) then
    raise exception 'No such recipe set' using errcode = 'P0002';
  end if;
  insert into public.recipe_set_subscriptions (household_id, set_id, created_by)
  values (p_household, p_set, (select auth.uid()))
  on conflict do nothing;
  -- Subscribing on purpose brings back this set's recipes the household had deleted.
  delete from public.recipe_catalogue_removals r
  using public.recipe_set_items i
  where r.household_id = p_household and i.set_id = p_set and i.recipe_slug = r.recipe_slug;
  return public.sync_recipe_sets(p_household);
end;
$$;

create or replace function public.add_catalogue_recipe(p_household uuid, p_slug text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.recipe_catalogue;
  found_id uuid;
begin
  if (select auth.uid()) is null or not public.is_household_member(p_household) then
    raise exception 'Not a member of this household' using errcode = '42501';
  end if;
  select * into c from public.recipe_catalogue
  where slug = p_slug and (private_to is null or private_to = p_household);
  if not found then
    raise exception 'No such catalogue recipe' using errcode = 'P0002';
  end if;

  delete from public.recipe_catalogue_removals where household_id = p_household and recipe_slug = p_slug;

  select id into found_id from public.recipes where household_id = p_household and catalogue_slug = p_slug;
  if found_id is not null then
    return found_id;
  end if;

  select id into found_id from public.recipes
  where household_id = p_household and lower(trim(title)) = lower(trim(c.title))
  order by catalogue_slug is not null, updated_at desc
  limit 1;
  if found_id is not null then
    update public.recipes set catalogue_slug = p_slug where id = found_id and catalogue_slug is null;
    return found_id;
  end if;

  insert into public.recipes (
    household_id, title, summary, servings, prep_minutes, cook_minutes, fridge_days, freezer_friendly,
    ingredients, method, tags, source_url, photo_url, created_by, catalogue_slug
  )
  values (
    p_household, c.title, c.summary, c.servings, c.prep_minutes, c.cook_minutes, c.fridge_days, c.freezer_friendly,
    c.ingredients, c.method, c.tags, c.source_url, c.photo_url, (select auth.uid()), c.slug
  )
  returning id into found_id;
  return found_id;
end;
$$;
