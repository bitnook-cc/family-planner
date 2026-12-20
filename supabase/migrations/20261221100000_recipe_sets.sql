-- Recipe sets: curated collections (e.g. "One pot and one pan") that
-- households subscribe to. The catalogue and the sets are maintained by us
-- (scripts/publish-recipe-sets.mjs) and are read-only to the apps.
--
-- Subscribing copies the set's recipes into the household's own recipes, where
-- they can be edited like any other. Recipes added to a set later reach every
-- subscriber automatically. A copy remembers its catalogue slug, so nothing is
-- added twice; a recipe the household already has under the same title is
-- linked instead of copied; and a copy the household deletes stays deleted.

create table public.recipe_catalogue (
  slug text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 120),
  title text not null check (char_length(trim(title)) between 1 and 160),
  summary text check (summary is null or char_length(summary) <= 2000),
  servings integer not null default 4 check (servings between 1 and 100),
  prep_minutes integer check (prep_minutes is null or prep_minutes between 0 and 1440),
  cook_minutes integer check (cook_minutes is null or cook_minutes between 0 and 1440),
  fridge_days integer check (fridge_days is null or fridge_days between 0 and 30),
  freezer_friendly boolean not null default false,
  ingredients jsonb not null default '[]'::jsonb check (public.valid_recipe_ingredients(ingredients)),
  method text check (method is null or char_length(method) <= 20000),
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  source_url text check (source_url is null or (char_length(source_url) <= 2000 and source_url ~* '^https?://')),
  photo_url text check (photo_url is null or (char_length(photo_url) <= 2000 and photo_url ~* '^https://')),
  updated_at timestamptz not null default now()
);

create table public.recipe_sets (
  id text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(id) <= 80),
  title text not null check (char_length(trim(title)) between 1 and 120),
  description text check (description is null or char_length(description) <= 1000),
  position integer not null default 0,
  updated_at timestamptz not null default now()
);

create table public.recipe_set_items (
  set_id text not null references public.recipe_sets(id) on delete cascade,
  recipe_slug text not null references public.recipe_catalogue(slug) on delete cascade,
  position integer not null default 0,
  added_at timestamptz not null default now(),
  primary key (set_id, recipe_slug)
);

create index recipe_set_items_recipe on public.recipe_set_items (recipe_slug);

create table public.recipe_set_subscriptions (
  household_id uuid not null references public.households(id) on delete cascade,
  set_id text not null references public.recipe_sets(id) on delete cascade,
  -- Copies are created in this person's name.
  created_by uuid not null references auth.users(id) on delete cascade,
  subscribed_at timestamptz not null default now(),
  primary key (household_id, set_id)
);

create index recipe_set_subscriptions_set on public.recipe_set_subscriptions (set_id);

-- Catalogue recipes a household deleted: a later sync must not bring them back.
create table public.recipe_catalogue_removals (
  household_id uuid not null references public.households(id) on delete cascade,
  recipe_slug text not null,
  removed_at timestamptz not null default now(),
  primary key (household_id, recipe_slug)
);

alter table public.recipes add column catalogue_slug text;
alter table public.recipes add constraint recipes_catalogue_slug_unique unique (household_id, catalogue_slug);
comment on column public.recipes.catalogue_slug is
  'The recipe_catalogue entry this recipe was copied from (or linked to), if any.';

alter table public.recipe_catalogue enable row level security;
alter table public.recipe_sets enable row level security;
alter table public.recipe_set_items enable row level security;
alter table public.recipe_set_subscriptions enable row level security;
alter table public.recipe_catalogue_removals enable row level security;

grant select on public.recipe_catalogue, public.recipe_sets, public.recipe_set_items to authenticated;
grant select, delete on public.recipe_set_subscriptions to authenticated;
grant select, delete on public.recipe_catalogue_removals to authenticated;

create policy "signed-in people can read the catalogue"
  on public.recipe_catalogue for select to authenticated using (true);
create policy "signed-in people can read recipe sets"
  on public.recipe_sets for select to authenticated using (true);
create policy "signed-in people can read recipe set items"
  on public.recipe_set_items for select to authenticated using (true);
create policy "members can read subscriptions"
  on public.recipe_set_subscriptions for select to authenticated
  using (public.is_household_member(household_id));
create policy "members can unsubscribe"
  on public.recipe_set_subscriptions for delete to authenticated
  using (public.is_household_member(household_id));
create policy "members can read removed catalogue recipes"
  on public.recipe_catalogue_removals for select to authenticated
  using (public.is_household_member(household_id));
create policy "members can bring removed catalogue recipes back"
  on public.recipe_catalogue_removals for delete to authenticated
  using (public.is_household_member(household_id));

-- Remember deleted copies, so a sync doesn't re-add them.
create function public.remember_removed_catalogue_recipe()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.catalogue_slug is not null then
    insert into public.recipe_catalogue_removals (household_id, recipe_slug)
    values (old.household_id, old.catalogue_slug)
    on conflict do nothing;
  end if;
  return old;
end;
$$;

create trigger recipes_remember_removed_catalogue_recipe
  after delete on public.recipes
  for each row execute function public.remember_removed_catalogue_recipe();

/**
 * Copy every subscribed set's recipes that a household doesn't have yet.
 * Pass a household to sync just that one, or null for every subscriber.
 * Returns the number of recipes added.
 */
create function public.sync_recipe_sets(p_household uuid default null)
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

revoke all on function public.sync_recipe_sets(uuid) from public, anon, authenticated;

/** Subscribe a household to a set and copy its recipes in. Returns how many were added. */
create function public.subscribe_recipe_set(p_household uuid, p_set text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select auth.uid()) is null or not public.is_household_member(p_household) then
    raise exception 'Not a member of this household' using errcode = '42501';
  end if;
  if not exists (select 1 from public.recipe_sets where id = p_set) then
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

revoke all on function public.subscribe_recipe_set(uuid, text) from public, anon;
grant execute on function public.subscribe_recipe_set(uuid, text) to authenticated;

/**
 * Merge recipes that share a title: keep one (a catalogue copy first, then the
 * most recently edited), point meal plans at it, delete the rest. Returns how
 * many were removed.
 */
create function public.merge_duplicate_recipes(p_household uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  removed integer;
begin
  if (select auth.uid()) is null or not public.is_household_member(p_household) then
    raise exception 'Not a member of this household' using errcode = '42501';
  end if;

  create temporary table duplicates on commit drop as
  select id, first_value(id) over (
    partition by lower(trim(title))
    order by (catalogue_slug is not null) desc, updated_at desc, id
  ) as keep_id
  from public.recipes
  where household_id = p_household;
  delete from duplicates where id = keep_id;

  update public.meal_plan_entries e
  set recipe_id = d.keep_id
  from duplicates d
  where e.household_id = p_household and e.recipe_id = d.id;

  -- A duplicate that happens to be a catalogue copy isn't a removal.
  update public.recipes r set catalogue_slug = null
  from duplicates d where r.id = d.id and r.catalogue_slug is not null;

  delete from public.recipes r using duplicates d where r.id = d.id and r.household_id = p_household;
  get diagnostics removed = row_count;
  drop table duplicates;
  return removed;
end;
$$;

revoke all on function public.merge_duplicate_recipes(uuid) from public, anon;
grant execute on function public.merge_duplicate_recipes(uuid) to authenticated;

-- New recipes in a set reach every subscriber as soon as they're published.
create function public.sync_recipe_sets_after_publish()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.sync_recipe_sets(null);
  return null;
end;
$$;

create trigger recipe_set_items_sync
  after insert on public.recipe_set_items
  for each statement execute function public.sync_recipe_sets_after_publish();

comment on table public.recipe_catalogue is 'Curated recipes, published from the repo by scripts/publish-recipe-sets.mjs.';
comment on table public.recipe_sets is 'Curated recipe sets that households can subscribe to.';
comment on table public.recipe_set_subscriptions is 'Households subscribed to a recipe set; new recipes in the set are copied to them.';
