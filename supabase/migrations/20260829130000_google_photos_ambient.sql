create table public.google_photos_connections (
  household_id uuid primary key references public.households(id) on delete cascade,
  configured_by uuid not null references auth.users(id) on delete cascade,
  device_id text not null unique check (char_length(device_id) between 1 and 500),
  request_id uuid not null unique,
  display_name text not null check (char_length(display_name) between 1 and 100),
  provider_email text not null check (char_length(provider_email) between 3 and 320),
  settings_uri text not null check (char_length(settings_uri) between 1 and 2048),
  access_token_ciphertext text not null,
  access_token_iv text not null,
  refresh_token_ciphertext text not null,
  refresh_token_iv text not null,
  access_token_expires_at timestamptz not null,
  granted_scopes text[] not null default '{}',
  media_sources jsonb not null default '[]'::jsonb,
  media_sources_set boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (household_id, configured_by)
    references public.household_members(household_id, user_id) on delete cascade
);

create table public.google_photos_oauth_attempts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null unique,
  device_code_ciphertext text not null,
  device_code_iv text not null,
  user_code text not null check (char_length(user_code) between 1 and 100),
  verification_url text not null check (char_length(verification_url) between 1 and 2048),
  poll_interval_seconds integer not null check (poll_interval_seconds between 1 and 300),
  expires_at timestamptz not null,
  last_polled_at timestamptz,
  created_at timestamptz not null default now(),
  unique (household_id, user_id),
  foreign key (household_id, user_id)
    references public.household_members(household_id, user_id) on delete cascade
);

create index google_photos_attempts_expiry_idx
  on public.google_photos_oauth_attempts (expires_at);

alter table public.google_photos_connections enable row level security;
alter table public.google_photos_oauth_attempts enable row level security;

revoke all on public.google_photos_connections, public.google_photos_oauth_attempts
  from anon, authenticated;
grant all on public.google_photos_connections, public.google_photos_oauth_attempts
  to service_role;

comment on table public.google_photos_connections is
  'Server-only encrypted Google Photos Ambient API credentials and household photo-frame device state.';
comment on table public.google_photos_oauth_attempts is
  'Server-only short-lived limited-input OAuth device codes for Google Photos Ambient setup.';
