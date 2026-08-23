alter table public.households
  add column weather_location_name text,
  add column weather_latitude double precision,
  add column weather_longitude double precision;

alter table public.households
  add constraint households_weather_location_complete check (
    (
      weather_location_name is null
      and weather_latitude is null
      and weather_longitude is null
    )
    or (
      weather_location_name is not null
      and weather_latitude is not null
      and weather_longitude is not null
      and
      char_length(trim(weather_location_name)) between 1 and 160
      and weather_latitude between -90 and 90
      and weather_longitude between -180 and 180
    )
  );

grant update (
  weather_location_name,
  weather_latitude,
  weather_longitude,
  updated_at
) on public.households to authenticated;

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 160),
  notes text check (notes is null or char_length(notes) <= 2000),
  starts_on date not null,
  reminder_time time not null,
  recurrence text not null default 'none'
    check (recurrence in ('none', 'daily', 'weekdays', 'weekly')),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, household_id)
);

create table public.reminder_profile_assignments (
  household_id uuid not null references public.households(id) on delete cascade,
  reminder_id uuid not null,
  profile_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (reminder_id, profile_id),
  foreign key (reminder_id, household_id)
    references public.reminders(id, household_id) on delete cascade,
  foreign key (profile_id, household_id)
    references public.profiles(id, household_id) on delete cascade
);

create table public.reminder_acknowledgements (
  household_id uuid not null references public.households(id) on delete cascade,
  reminder_id uuid not null,
  occurrence_date date not null,
  acknowledged_by uuid not null references auth.users(id) on delete restrict,
  acknowledged_at timestamptz not null default now(),
  primary key (reminder_id, occurrence_date),
  foreign key (reminder_id, household_id)
    references public.reminders(id, household_id) on delete cascade
);

create index reminders_household_schedule
  on public.reminders (household_id, starts_on, reminder_time);
create index reminder_assignments_household_reminder
  on public.reminder_profile_assignments (household_id, reminder_id);
create index reminder_acknowledgements_household_occurrence
  on public.reminder_acknowledgements (household_id, occurrence_date);

alter table public.reminders enable row level security;
alter table public.reminder_profile_assignments enable row level security;
alter table public.reminder_acknowledgements enable row level security;

grant select, delete on public.reminders to authenticated;
grant insert (
  household_id,
  title,
  notes,
  starts_on,
  reminder_time,
  recurrence,
  created_by
) on public.reminders to authenticated;
grant update (
  title,
  notes,
  starts_on,
  reminder_time,
  recurrence,
  updated_at
) on public.reminders to authenticated;
grant select, insert, delete on public.reminder_profile_assignments to authenticated;
grant select, insert, delete on public.reminder_acknowledgements to authenticated;

create policy "members can read reminders"
  on public.reminders for select to authenticated
  using (public.is_household_member(household_id));

create policy "adults can create reminders"
  on public.reminders for insert to authenticated
  with check (
    public.is_household_adult(household_id)
    and created_by = (select auth.uid())
  );

create policy "adults can update reminders"
  on public.reminders for update to authenticated
  using (public.is_household_adult(household_id))
  with check (public.is_household_adult(household_id));

create policy "adults can delete reminders"
  on public.reminders for delete to authenticated
  using (public.is_household_adult(household_id));

create policy "members can read reminder assignments"
  on public.reminder_profile_assignments for select to authenticated
  using (public.is_household_member(household_id));

create policy "adults can create reminder assignments"
  on public.reminder_profile_assignments for insert to authenticated
  with check (public.is_household_adult(household_id));

create policy "adults can delete reminder assignments"
  on public.reminder_profile_assignments for delete to authenticated
  using (public.is_household_adult(household_id));

create policy "members can read reminder acknowledgements"
  on public.reminder_acknowledgements for select to authenticated
  using (public.is_household_member(household_id));

create policy "members can acknowledge reminders"
  on public.reminder_acknowledgements for insert to authenticated
  with check (
    public.is_household_member(household_id)
    and acknowledged_by = (select auth.uid())
  );

create policy "members can reopen reminders"
  on public.reminder_acknowledgements for delete to authenticated
  using (public.is_household_member(household_id));

alter table public.reminders replica identity full;
alter table public.reminder_profile_assignments replica identity full;
alter table public.reminder_acknowledgements replica identity full;

alter publication supabase_realtime add table public.reminders;
alter publication supabase_realtime add table public.reminder_profile_assignments;
alter publication supabase_realtime add table public.reminder_acknowledgements;

comment on column public.households.weather_location_name is
  'Household-visible general location label used for weather forecasts.';
comment on table public.reminders is
  'Household reminder definitions. Recurring acknowledgement state is stored per occurrence.';
comment on table public.reminder_acknowledgements is
  'A household-wide acknowledgement stops an active reminder on every connected device.';
