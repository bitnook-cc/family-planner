drop table public.google_photos_oauth_attempts;

create table public.google_photos_oauth_states (
  state_hash text primary key,
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null unique,
  display_name text not null check (char_length(display_name) between 1 and 100),
  return_origin text check (return_origin is null or char_length(return_origin) <= 2048),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  unique (household_id, user_id),
  foreign key (household_id, user_id)
    references public.household_members(household_id, user_id) on delete cascade
);

create index google_photos_oauth_states_expiry_idx
  on public.google_photos_oauth_states (expires_at);

alter table public.google_photos_oauth_states enable row level security;
revoke all on public.google_photos_oauth_states from anon, authenticated;
grant all on public.google_photos_oauth_states to service_role;

alter table public.google_photos_connections
  add column oauth_client_id text;

comment on table public.google_photos_oauth_states is
  'Server-only, single-use OAuth state for the experimental Google Photos Ambient web authorization flow.';
comment on column public.google_photos_connections.oauth_client_id is
  'OAuth client that created the Ambient device; resources remain bound to that client ID.';
