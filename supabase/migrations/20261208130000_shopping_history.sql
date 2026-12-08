-- Household-wide shopping history: powers shared add-bar suggestions and auto-categorisation.
-- Rows are written only by the trigger below (security definer); members can read their own household.

create function public.shopping_item_history_key(title text)
returns text
language sql
immutable
set search_path = ''
as $$
  select lower(regexp_replace(btrim(title), '\s+', ' ', 'g'));
$$;

create table public.shopping_item_history (
  household_id uuid not null references public.households(id) on delete cascade,
  normalized_name text not null check (char_length(normalized_name) between 1 and 160),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 160),
  category text not null default 'Uncategorised'
    check (char_length(btrim(category)) between 1 and 80),
  last_quantity numeric(10, 3) check (last_quantity is null or last_quantity > 0),
  last_unit text check (last_unit is null or char_length(last_unit) <= 40),
  last_note text check (last_note is null or char_length(last_note) <= 2000),
  -- Zero means "category correction only": remembered for auto-categorising, not suggested.
  times_bought integer not null default 0 check (times_bought >= 0),
  last_bought_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (household_id, normalized_name)
);

create index shopping_item_history_household_recent
  on public.shopping_item_history (household_id, last_bought_at desc nulls last);

alter table public.shopping_item_history enable row level security;

revoke all on public.shopping_item_history from anon, authenticated;
grant select on public.shopping_item_history to authenticated;

create policy "members can read shopping history"
  on public.shopping_item_history for select to authenticated
  using (public.is_household_member(household_id));

create function public.record_shopping_item_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.completed_at is not null and old.completed_at is null then
    -- Bought: count it (re-sending the same completion is a no-op because old.completed_at is set).
    insert into public.shopping_item_history as history (
      household_id, normalized_name, display_name, category,
      last_quantity, last_unit, last_note, times_bought, last_bought_at, updated_at
    ) values (
      new.household_id, public.shopping_item_history_key(new.title), btrim(new.title), new.category,
      new.quantity, new.unit, new.note, 1, new.completed_at, now()
    )
    on conflict (household_id, normalized_name) do update set
      display_name = excluded.display_name,
      category = case
        when excluded.category = 'Uncategorised' then history.category
        else excluded.category
      end,
      last_quantity = excluded.last_quantity,
      last_unit = excluded.last_unit,
      last_note = excluded.last_note,
      times_bought = history.times_bought + 1,
      last_bought_at = greatest(history.last_bought_at, excluded.last_bought_at),
      updated_at = now();
  elsif new.category is distinct from old.category and new.category <> 'Uncategorised' then
    -- A corrected category is remembered so the next add of this name lands in the right aisle.
    insert into public.shopping_item_history as history (
      household_id, normalized_name, display_name, category, times_bought, updated_at
    ) values (
      new.household_id, public.shopping_item_history_key(new.title), btrim(new.title), new.category, 0, now()
    )
    on conflict (household_id, normalized_name) do update set
      category = excluded.category,
      updated_at = now();
  end if;
  return null;
end;
$$;

revoke all on function public.record_shopping_item_history() from public;

create trigger shopping_items_record_history
  after update of completed_at, category on public.shopping_items
  for each row execute function public.record_shopping_item_history();

-- Offline clients generate item ids so a replayed insert is idempotent (duplicate key = already saved).
grant insert (id) on public.shopping_items to authenticated;

-- Seed history from items already ticked off.
insert into public.shopping_item_history (
  household_id, normalized_name, display_name, category,
  last_quantity, last_unit, last_note, times_bought, last_bought_at
)
select distinct on (household_id, public.shopping_item_history_key(title))
  household_id, public.shopping_item_history_key(title), btrim(title), category,
  quantity, unit, note, 1, completed_at
from public.shopping_items
where completed_at is not null
order by household_id, public.shopping_item_history_key(title), completed_at desc
on conflict do nothing;

comment on table public.shopping_item_history is
  'Household-shared purchase history for shopping suggestions and auto-categorisation. Written by trigger only.';
