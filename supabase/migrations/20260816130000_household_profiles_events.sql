create unique index household_members_one_household_per_user
  on public.household_members (user_id);

delete from public.google_oauth_states;

alter table public.google_oauth_states
  add column household_id uuid not null references public.households(id) on delete cascade;

revoke update on public.households from authenticated;
grant update (name, timezone, updated_at) on public.households to authenticated;
revoke insert, update on public.profiles from authenticated;
grant insert (household_id, kind, name, colour) on public.profiles to authenticated;
grant update (name, kind, colour, updated_at) on public.profiles to authenticated;
grant delete on public.profiles to authenticated;

create policy "adults can update their household"
  on public.households for update
  to authenticated
  using (public.is_household_adult(id))
  with check (public.is_household_adult(id));

create policy "adults can delete unlinked household profiles"
  on public.profiles for delete
  to authenticated
  using (
    public.is_household_adult(household_id)
    and linked_user_id is null
  );

create table public.household_invitations (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  profile_id uuid references public.profiles(id) on delete set null,
  email text not null check (email = lower(trim(email)) and char_length(email) between 3 and 320),
  role text not null default 'adult' check (role = 'adult'),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked')),
  invited_by uuid not null references auth.users(id) on delete restrict,
  accepted_by uuid references auth.users(id) on delete set null,
  expires_at timestamptz not null default (now() + interval '14 days'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index household_invitations_one_pending_profile
  on public.household_invitations (profile_id)
  where status = 'pending' and profile_id is not null;

create unique index household_invitations_one_pending_email
  on public.household_invitations (email)
  where status = 'pending';

create index household_invitations_pending_email_idx
  on public.household_invitations (email, expires_at)
  where status = 'pending';

alter table public.household_invitations enable row level security;
grant select, delete on public.household_invitations to authenticated;
grant insert (household_id, profile_id, email, invited_by) on public.household_invitations to authenticated;
grant update (status, updated_at) on public.household_invitations to authenticated;

create policy "adults can read household invitations"
  on public.household_invitations for select
  to authenticated
  using (public.is_household_adult(household_id));

create policy "adults can create household invitations"
  on public.household_invitations for insert
  to authenticated
  with check (
    public.is_household_adult(household_id)
    and invited_by = (select auth.uid())
    and status = 'pending'
    and (
      profile_id is null
      or exists (
        select 1 from public.profiles as invited_profile
        where invited_profile.id = household_invitations.profile_id
          and invited_profile.household_id = household_invitations.household_id
          and invited_profile.linked_user_id is null
      )
    )
  );

create policy "adults can update household invitations"
  on public.household_invitations for update
  to authenticated
  using (public.is_household_adult(household_id))
  with check (public.is_household_adult(household_id));

create policy "adults can delete household invitations"
  on public.household_invitations for delete
  to authenticated
  using (public.is_household_adult(household_id));

create function public.expire_old_household_invitations()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.household_invitations
  set status = 'revoked', updated_at = now()
  where email = new.email
    and status = 'pending'
    and expires_at <= now();
  return new;
end;
$$;

revoke all on function public.expire_old_household_invitations() from public;

create trigger expire_old_household_invitations_before_insert
  before insert on public.household_invitations
  for each row execute procedure public.expire_old_household_invitations();

alter table public.profiles
  add constraint linked_profiles_are_adults check (linked_user_id is null or kind = 'adult');

create table public.event_colour_overrides (
  household_id uuid not null references public.households(id) on delete cascade,
  calendar_id text not null,
  event_id text not null,
  colour text not null check (colour ~ '^#[0-9a-fA-F]{6}$'),
  updated_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (household_id, calendar_id, event_id)
);

alter table public.event_colour_overrides enable row level security;
grant select on public.event_colour_overrides to authenticated;

create policy "members can read household event colour overrides"
  on public.event_colour_overrides for select
  to authenticated
  using (public.is_household_member(household_id));

create policy "adults can create household event colour overrides"
  on public.event_colour_overrides for insert
  to authenticated
  with check (
    public.is_household_adult(household_id)
    and updated_by = (select auth.uid())
  );

create policy "adults can update household event colour overrides"
  on public.event_colour_overrides for update
  to authenticated
  using (public.is_household_adult(household_id))
  with check (
    public.is_household_adult(household_id)
    and updated_by = (select auth.uid())
  );

create policy "adults can delete household event colour overrides"
  on public.event_colour_overrides for delete
  to authenticated
  using (public.is_household_adult(household_id));

create or replace function public.create_household_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_household_id uuid;
  display_name text;
  invitation public.household_invitations%rowtype;
begin
  display_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Adult'
  );

  select *
  into invitation
  from public.household_invitations
  where email = lower(trim(coalesce(new.email, '')))
    and status = 'pending'
    and expires_at > now()
  order by created_at
  limit 1
  for update skip locked;

  if invitation.id is not null then
    insert into public.household_members (household_id, user_id, role)
    values (invitation.household_id, new.id, invitation.role);

    if invitation.profile_id is not null then
      update public.profiles
      set linked_user_id = new.id, kind = 'adult', updated_at = now()
      where id = invitation.profile_id
        and household_id = invitation.household_id
        and linked_user_id is null;

      if not found then
        raise exception 'Invited profile is unavailable';
      end if;
    else
      insert into public.profiles (household_id, linked_user_id, kind, name, colour)
      values (invitation.household_id, new.id, 'adult', display_name, '#bb684c');
    end if;

    update public.household_invitations
    set status = 'accepted', accepted_by = new.id, updated_at = now()
    where id = invitation.id;
  else
    insert into public.households (name, created_by)
    values (display_name || '''s household', new.id)
    returning id into new_household_id;

    insert into public.household_members (household_id, user_id, role)
    values (new_household_id, new.id, 'owner');

    insert into public.profiles (household_id, linked_user_id, kind, name, colour)
    values (new_household_id, new.id, 'adult', display_name, '#2f776e');
  end if;

  return new;
end;
$$;

comment on table public.household_invitations is
  'A pending invitation makes a new signup join the inviting household instead of creating another.';

comment on index public.household_members_one_household_per_user is
  'An authenticated account belongs to exactly one household; many isolated households may exist.';
