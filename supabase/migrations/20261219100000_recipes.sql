-- Recipes: the household's own meal-prep collection, used by the separate
-- Homebase Recipes app. Ingredients sit inside the recipe as an ordered JSON
-- list, so a recipe saves (and works offline) as one record; "Add to shopping"
-- copies them into public.shopping_items.

create function public.valid_recipe_ingredients(ingredients jsonb)
returns boolean
language sql
immutable
set search_path = public
as $$
  select jsonb_typeof(ingredients) = 'array'
    and jsonb_array_length(ingredients) <= 100
    and not exists (
      select 1
      from jsonb_array_elements(ingredients) as ingredient
      where jsonb_typeof(ingredient) <> 'object'
        or jsonb_typeof(ingredient -> 'name') is distinct from 'string'
        or char_length(trim(ingredient ->> 'name')) not between 1 and 160
        or (ingredient ? 'quantity' and jsonb_typeof(ingredient -> 'quantity') not in ('number', 'null'))
        or (jsonb_typeof(ingredient -> 'quantity') = 'number' and (ingredient ->> 'quantity')::numeric <= 0)
        or (ingredient ? 'unit' and jsonb_typeof(ingredient -> 'unit') not in ('string', 'null'))
        or char_length(coalesce(ingredient ->> 'unit', '')) > 40
        or (ingredient ? 'note' and jsonb_typeof(ingredient -> 'note') not in ('string', 'null'))
        or char_length(coalesce(ingredient ->> 'note', '')) > 200
    );
$$;

create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 160),
  summary text check (summary is null or char_length(summary) <= 2000),
  servings integer not null default 4 check (servings between 1 and 100),
  prep_minutes integer check (prep_minutes is null or prep_minutes between 0 and 1440),
  cook_minutes integer check (cook_minutes is null or cook_minutes between 0 and 1440),
  -- Meal prep: how long cooked portions keep, and whether they freeze.
  fridge_days integer check (fridge_days is null or fridge_days between 0 and 30),
  freezer_friendly boolean not null default false,
  ingredients jsonb not null default '[]'::jsonb check (public.valid_recipe_ingredients(ingredients)),
  method text check (method is null or char_length(method) <= 20000),
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  source_url text check (source_url is null or (char_length(source_url) <= 2000 and source_url ~* '^https?://')),
  photo_url text check (photo_url is null or (char_length(photo_url) <= 2000 and photo_url ~* '^https://')),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, household_id)
);

create index recipes_household_title on public.recipes (household_id, lower(title));

alter table public.recipes enable row level security;

grant select, delete on public.recipes to authenticated;
grant insert (
  id, household_id, title, summary, servings, prep_minutes, cook_minutes,
  fridge_days, freezer_friendly, ingredients, method, tags, source_url, photo_url, created_by
) on public.recipes to authenticated;
grant update (
  title, summary, servings, prep_minutes, cook_minutes,
  fridge_days, freezer_friendly, ingredients, method, tags, source_url, photo_url, updated_at
) on public.recipes to authenticated;

create policy "members can read recipes"
  on public.recipes for select to authenticated
  using (public.is_household_member(household_id));
create policy "members can create recipes"
  on public.recipes for insert to authenticated
  with check (
    public.is_household_member(household_id)
    and created_by = (select auth.uid())
  );
create policy "members can update recipes"
  on public.recipes for update to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));
create policy "members can delete recipes"
  on public.recipes for delete to authenticated
  using (public.is_household_member(household_id));

alter table public.recipes replica identity full;
alter publication supabase_realtime add table public.recipes;

comment on table public.recipes is
  'Household recipes for the Homebase Recipes app. Ingredients are an ordered JSON list of {name, quantity, unit, note}.';
