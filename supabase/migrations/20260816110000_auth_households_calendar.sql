create extension if not exists pgcrypto;

create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 100),
  timezone text not null default 'Australia/Sydney',
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.household_members (
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'adult')),
  created_at timestamptz not null default now(),
  primary key (household_id, user_id)
);

create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  linked_user_id uuid references auth.users(id) on delete set null,
  kind text not null check (kind in ('adult', 'child')),
  name text not null check (char_length(name) between 1 and 80),
  colour text not null check (colour ~ '^#[0-9a-fA-F]{6}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index profiles_one_per_linked_user
  on public.profiles (household_id, linked_user_id)
  where linked_user_id is not null;

create table public.google_calendar_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  provider_email text not null,
  access_token_ciphertext text not null,
  access_token_iv text not null,
  refresh_token_ciphertext text not null,
  refresh_token_iv text not null,
  access_token_expires_at timestamptz not null,
  granted_scopes text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.google_oauth_states (
  state_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.household_calendar_settings (
  household_id uuid primary key references public.households(id) on delete cascade,
  connection_id uuid not null references public.google_calendar_connections(id) on delete cascade,
  default_calendar_id text not null,
  configured_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index google_oauth_states_expiry_idx on public.google_oauth_states (expires_at);

alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.profiles enable row level security;
alter table public.google_calendar_connections enable row level security;
alter table public.google_oauth_states enable row level security;
alter table public.household_calendar_settings enable row level security;

grant select on public.households, public.household_members, public.profiles to authenticated;
grant insert, update on public.profiles to authenticated;
revoke all on public.google_calendar_connections, public.google_oauth_states,
  public.household_calendar_settings from anon, authenticated;

create function public.is_household_member(target_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.household_members
    where household_id = target_household_id
      and user_id = auth.uid()
  );
$$;

create function public.is_household_adult(target_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.household_members
    where household_id = target_household_id
      and user_id = auth.uid()
      and role in ('owner', 'adult')
  );
$$;

revoke all on function public.is_household_member(uuid) from public;
revoke all on function public.is_household_adult(uuid) from public;
grant execute on function public.is_household_member(uuid) to authenticated;
grant execute on function public.is_household_adult(uuid) to authenticated;

create policy "members can read their household"
  on public.households for select
  to authenticated
  using (public.is_household_member(id));

create policy "members can read household membership"
  on public.household_members for select
  to authenticated
  using (public.is_household_member(household_id));

create policy "members can read household profiles"
  on public.profiles for select
  to authenticated
  using (public.is_household_member(household_id));

create policy "adults can create household profiles"
  on public.profiles for insert
  to authenticated
  with check (public.is_household_adult(household_id));

create policy "adults can update household profiles"
  on public.profiles for update
  to authenticated
  using (public.is_household_adult(household_id))
  with check (public.is_household_adult(household_id));

create function public.create_household_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  household_id uuid;
  display_name text;
begin
  display_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Adult'
  );

  insert into public.households (name, created_by)
  values (display_name || '''s household', new.id)
  returning id into household_id;

  insert into public.household_members (household_id, user_id, role)
  values (household_id, new.id, 'owner');

  insert into public.profiles (household_id, linked_user_id, kind, name, colour)
  values (household_id, new.id, 'adult', display_name, '#2f776e');

  return new;
end;
$$;

revoke all on function public.create_household_for_new_user() from public;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.create_household_for_new_user();

comment on table public.google_calendar_connections is
  'Server-only encrypted Google OAuth credentials. No client RLS policy is intentional.';

comment on table public.google_oauth_states is
  'Server-only short-lived OAuth state hashes. No client RLS policy is intentional.';

comment on table public.household_calendar_settings is
  'Server-managed household default Calendar selection. Read through the Calendar Edge Function.';
