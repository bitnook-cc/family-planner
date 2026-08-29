drop table if exists public.google_photos_oauth_states;

alter table public.google_photos_connections
  drop column if exists oauth_client_id;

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

alter table public.google_photos_oauth_attempts enable row level security;
revoke all on public.google_photos_oauth_attempts from anon, authenticated;
grant all on public.google_photos_oauth_attempts to service_role;

comment on table public.google_photos_oauth_attempts is
  'Server-only short-lived limited-input OAuth device codes for Google Photos Ambient setup.';
