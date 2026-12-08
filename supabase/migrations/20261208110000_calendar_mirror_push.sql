-- Google Calendar: tasks mirrored into a dedicated "Homebase" calendar, push
-- (events.watch) sync signals for open clients, and per-person event options.

alter table public.household_calendar_settings
  add column mirror_tasks boolean not null default false,
  add column mirror_calendar_id text,
  add column mirror_connection_id uuid
    references public.google_calendar_connections(id) on delete set null,
  add column colour_events_by_person boolean not null default false,
  add column invite_linked_adults boolean not null default false;

comment on column public.household_calendar_settings.mirror_calendar_id is
  'Google calendar ("Homebase") that receives dated tasks as events, owned by mirror_connection_id.';

-- What Homebase last wrote to Google for each mirrored task.
create table public.task_calendar_mirrors (
  task_id uuid primary key references public.tasks(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  calendar_id text not null,
  google_event_id text not null,
  etag text,
  synced_hash text not null,
  updated_at timestamptz not null default now()
);
create index task_calendar_mirrors_household on public.task_calendar_mirrors (household_id);
alter table public.task_calendar_mirrors enable row level security;
revoke all on public.task_calendar_mirrors from anon, authenticated;
grant all on public.task_calendar_mirrors to service_role;

-- Google push channels. The channel token is a secret: only its hash is
-- stored, and browsers have no access to this table.
create table public.google_calendar_watch_channels (
  id uuid primary key,
  household_id uuid not null references public.households(id) on delete cascade,
  calendar_id text not null,
  connection_id uuid not null references public.google_calendar_connections(id) on delete cascade,
  resource_id text,
  token_hash text not null,
  sync_token text,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index google_calendar_watch_channels_source
  on public.google_calendar_watch_channels (household_id, calendar_id);
create index google_calendar_watch_channels_expiry
  on public.google_calendar_watch_channels (expires_at);
alter table public.google_calendar_watch_channels enable row level security;
revoke all on public.google_calendar_watch_channels from anon, authenticated;
grant all on public.google_calendar_watch_channels to service_role;

-- Bumped when Google reports a change in a household source calendar. Clients
-- subscribe through Realtime and re-sync their local replica immediately.
create table public.calendar_sync_signals (
  household_id uuid primary key references public.households(id) on delete cascade,
  changed_at timestamptz not null default now()
);
alter table public.calendar_sync_signals enable row level security;
revoke all on public.calendar_sync_signals from anon, authenticated;
grant select on public.calendar_sync_signals to authenticated;
grant all on public.calendar_sync_signals to service_role;
create policy "members can read calendar sync signals"
  on public.calendar_sync_signals for select to authenticated
  using (public.is_household_member(household_id));

alter publication supabase_realtime add table public.calendar_sync_signals;
