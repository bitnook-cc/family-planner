create table public.shopping_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 160),
  quantity numeric(10, 3) check (quantity is null or quantity > 0),
  unit text check (unit is null or char_length(unit) <= 40),
  category text not null default 'Uncategorised'
    check (char_length(trim(category)) between 1 and 80),
  note text check (note is null or char_length(note) <= 2000),
  completed_at timestamptz,
  completed_by uuid references auth.users(id) on delete set null,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, household_id),
  check (
    (completed_at is null and completed_by is null)
    or completed_at is not null
  )
);

create index shopping_items_household_status_created
  on public.shopping_items (household_id, completed_at, created_at);

alter table public.shopping_items enable row level security;

grant select, delete on public.shopping_items to authenticated;
grant insert (
  household_id,
  title,
  quantity,
  unit,
  category,
  note,
  created_by
) on public.shopping_items to authenticated;
grant update (
  title,
  quantity,
  unit,
  category,
  note,
  completed_at,
  completed_by,
  updated_at
) on public.shopping_items to authenticated;

create policy "members can read shopping items"
  on public.shopping_items for select to authenticated
  using (public.is_household_member(household_id));
create policy "members can create shopping items"
  on public.shopping_items for insert to authenticated
  with check (
    public.is_household_member(household_id)
    and created_by = (select auth.uid())
  );
create policy "members can update shopping items"
  on public.shopping_items for update to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));
create policy "members can delete shopping items"
  on public.shopping_items for delete to authenticated
  using (public.is_household_member(household_id));

alter table public.shopping_items replica identity full;
alter publication supabase_realtime add table public.shopping_items;

comment on table public.shopping_items is
  'Household-shared shopping items. Completed names may also be retained in a device-local typeahead cache.';
