-- The household's meal plan: what's eaten on which day, usually one of its recipes.

create table public.meal_plan_entries (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  day date not null,
  meal text not null check (meal in ('breakfast', 'lunch', 'dinner', 'snack')),
  recipe_id uuid,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  servings integer check (servings is null or servings between 1 and 100),
  note text check (note is null or char_length(note) <= 200),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Only the household's own recipes; deleting one keeps the entry and clears the link.
  foreign key (recipe_id, household_id) references public.recipes(id, household_id) on delete set null (recipe_id)
);

create index meal_plan_entries_household_day on public.meal_plan_entries (household_id, day);

alter table public.meal_plan_entries enable row level security;

grant select, delete on public.meal_plan_entries to authenticated;
grant insert (id, household_id, day, meal, recipe_id, title, servings, note, created_by)
  on public.meal_plan_entries to authenticated;
grant update (day, meal, recipe_id, title, servings, note, updated_at)
  on public.meal_plan_entries to authenticated;

create policy "members can read the meal plan"
  on public.meal_plan_entries for select to authenticated
  using (public.is_household_member(household_id));
create policy "members can plan meals"
  on public.meal_plan_entries for insert to authenticated
  with check (
    public.is_household_member(household_id)
    and created_by = (select auth.uid())
  );
create policy "members can change the meal plan"
  on public.meal_plan_entries for update to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));
create policy "members can remove planned meals"
  on public.meal_plan_entries for delete to authenticated
  using (public.is_household_member(household_id));

alter table public.meal_plan_entries replica identity full;
alter publication supabase_realtime add table public.meal_plan_entries;

comment on table public.meal_plan_entries is
  'The household meal plan: a recipe (or free text) for a day and meal, shown in the planner''s Meals tab and dashboard widget.';
