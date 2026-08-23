alter table public.google_oauth_states
  add column return_origin text;

alter table public.google_oauth_states
  add constraint google_oauth_states_return_origin_length
  check (return_origin is null or char_length(return_origin) between 1 and 2048);

comment on column public.google_oauth_states.return_origin is
  'Validated initiating app origin used to return from the Google OAuth callback.';
