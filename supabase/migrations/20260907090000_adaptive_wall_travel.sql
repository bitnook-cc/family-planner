alter table public.households
  add column travel_enabled boolean not null default false,
  add column travel_buffer_minutes integer not null default 10 check (travel_buffer_minutes between 0 and 120);
grant update (travel_enabled, travel_buffer_minutes) on public.households to authenticated;
alter table public.push_subscriptions add column leave_time boolean not null default false;

create table public.travel_plans (
  id uuid primary key default gen_random_uuid(), household_id uuid not null references public.households(id) on delete cascade,
  calendar_id text not null, event_id text not null, fingerprint text not null,
  title text not null, destination text not null, starts_at timestamptz not null,
  duration_seconds integer not null, leave_at timestamptz not null,
  recipient_ids uuid[] not null default '{}', estimated_at timestamptz not null default now(),
  verified_at timestamptz not null default now(), valid_until timestamptz not null,
  unique (household_id, calendar_id, event_id),
  foreign key (household_id, calendar_id) references public.household_calendar_sources(household_id, calendar_id) on delete cascade
);
create table public.travel_sync_state (
  household_id uuid primary key references public.households(id) on delete cascade,
  claimed_at timestamptz not null default now(), message text
);
create table public.routes_daily_usage (day date primary key, requests integer not null default 0);
alter table public.travel_plans enable row level security;
alter table public.travel_sync_state enable row level security;
alter table public.routes_daily_usage enable row level security;
revoke all on public.travel_plans, public.travel_sync_state, public.routes_daily_usage from anon, authenticated;
grant all on public.travel_plans, public.travel_sync_state, public.routes_daily_usage to service_role;

create function public.claim_travel_sync(target_household uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  insert into public.travel_sync_state (household_id) values (target_household)
  on conflict (household_id) do update set claimed_at = now(), message = null
    where travel_sync_state.claimed_at < now() - interval '2 minutes';
  return found;
end; $$;
create function public.claim_routes_budget(request_limit integer) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  insert into public.routes_daily_usage (day, requests) values ((now() at time zone 'UTC')::date, 1)
  on conflict (day) do update set requests = routes_daily_usage.requests + 1
    where routes_daily_usage.requests < greatest(1, least(request_limit, 10000));
  return found;
end; $$;
revoke all on function public.claim_travel_sync(uuid), public.claim_routes_budget(integer) from public;
grant execute on function public.claim_travel_sync(uuid), public.claim_routes_budget(integer) to service_role;

alter table public.push_notification_outbox alter column task_id drop not null;
alter table public.push_notification_outbox drop constraint push_notification_outbox_kind_check;
alter table public.push_notification_outbox add constraint push_notification_outbox_kind_check
  check (kind in ('task_assigned', 'task_due', 'household_task_due', 'leave_time'));
alter table public.push_notification_outbox add column travel_plan_id uuid references public.travel_plans(id) on delete cascade;
alter table public.push_notification_outbox add constraint push_notification_target_check
  check ((kind = 'leave_time' and travel_plan_id is not null and task_id is null) or (kind <> 'leave_time' and task_id is not null and travel_plan_id is null));

create function public.enqueue_leave_notifications(target_household uuid default null) returns void
language sql security definer set search_path = public as $$
  insert into public.push_notification_outbox (household_id, recipient_user_id, travel_plan_id, kind, title, body, target_url, dedupe_key)
  select p.household_id, recipient, p.id, 'leave_time', 'Time to leave',
    left(p.title || ' · about ' || ceil(p.duration_seconds / 60.0)::text || ' min driving from your household location', 500),
    '/calendar?date=' || (p.starts_at at time zone h.timezone)::date,
    'leave:' || p.id || ':' || p.starts_at || ':' || recipient
  from public.travel_plans p join public.households h on h.id = p.household_id
  cross join lateral unnest(p.recipient_ids) recipient
  where (target_household is null or p.household_id = target_household)
    and h.travel_enabled and p.leave_at <= now() and p.starts_at > now()
    and p.verified_at > now() - interval '3 minutes' and p.valid_until > now()
    and exists (select 1 from public.push_subscriptions s where s.household_id = p.household_id and s.user_id = recipient and s.enabled and s.leave_time)
    and exists (select 1 from public.household_members m where m.household_id = p.household_id and m.user_id = recipient)
  on conflict (dedupe_key) do nothing;
$$;
create function public.leave_message_is_current(message_id bigint) returns boolean
language sql security definer set search_path = public as $$
  select exists (
    select 1 from public.push_notification_outbox o join public.travel_plans p on p.id = o.travel_plan_id
    join public.households h on h.id = p.household_id
    where o.id = message_id and h.travel_enabled and p.household_id = o.household_id
      and o.recipient_user_id = any(p.recipient_ids) and p.starts_at > now() and p.leave_at <= now()
      and exists (select 1 from public.household_members m where m.household_id = p.household_id and m.user_id = o.recipient_user_id)
      and p.valid_until > now() and p.verified_at > now() - interval '3 minutes'
      and o.dedupe_key = 'leave:' || p.id || ':' || p.starts_at || ':' || o.recipient_user_id
  );
$$;
revoke all on function public.enqueue_leave_notifications(uuid), public.leave_message_is_current(bigint) from public;
grant execute on function public.enqueue_leave_notifications(uuid), public.leave_message_is_current(bigint) to service_role;

-- Bound cron work and service least-recently-checked households first.
create function public.travel_households_to_refresh(target_household uuid default null)
returns table (household_id uuid) language sql security definer set search_path = public as $$
  delete from public.travel_plans where starts_at < now() - interval '1 hour';
  delete from public.routes_daily_usage where day < current_date - 30;
  select h.id from public.households h left join public.travel_sync_state state on state.household_id = h.id
  where h.travel_enabled and (target_household is null or h.id = target_household)
    and exists (select 1 from public.push_subscriptions s where s.household_id = h.id and s.enabled and s.leave_time)
  order by state.claimed_at asc nulls first limit 2;
$$;
revoke all on function public.travel_households_to_refresh(uuid) from public;
grant execute on function public.travel_households_to_refresh(uuid) to service_role;
