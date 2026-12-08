-- Actionable Web Push: "Done" and "Snooze 10 min" buttons on task notifications.
--
-- The service worker has no user session, so each delivered task notification
-- carries a random capability token. Only the token's SHA-256 hash is stored.
-- The unauthenticated push-action Edge Function hashes the presented token and
-- calls apply_push_action, which validates it and performs the action.

create table public.push_action_tokens (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  outbox_id bigint not null references public.push_notification_outbox(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null,
  task_id uuid not null,
  occurrence_date date not null,
  actions text[] not null check (
    cardinality(actions) between 1 and 2 and actions <@ array['done', 'snooze']::text[]
  ),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (household_id, user_id)
    references public.household_members(household_id, user_id) on delete cascade,
  foreign key (task_id, household_id)
    references public.tasks(id, household_id) on delete cascade
);

create index push_action_tokens_expires on public.push_action_tokens (expires_at);
create index push_action_tokens_outbox on public.push_action_tokens (outbox_id);

alter table public.push_action_tokens enable row level security;
revoke all on public.push_action_tokens from anon, authenticated;
grant all on public.push_action_tokens to service_role;

comment on table public.push_action_tokens is
  'Hashed, expiring capability tokens behind notification action buttons. Only Edge Functions can access them.';

-- What a delivered message may act on: the actionable leaf task and the
-- household-local date. Returns no row for non-task messages and for tasks
-- whose completion is derived from subtasks.
create function public.push_action_context(message_id bigint)
returns table (
  task_id uuid,
  occurrence_date date,
  task_due_date date,
  local_today date
)
language sql
stable
security definer
set search_path = public
as $$
  select task.id, message.occurrence_date,
    coalesce(parent.due_date, task.due_date),
    (now() at time zone household.timezone)::date
  from public.push_notification_outbox as message
  join public.tasks as task
    on task.id = message.task_id and task.household_id = message.household_id
  left join public.tasks as parent on parent.id = task.parent_task_id
  join public.households as household on household.id = message.household_id
  where message.id = message_id
    and not exists (
      select 1 from public.tasks as child
      where child.parent_task_id = task.id and child.household_id = task.household_id
    );
$$;

-- Returns: done | snoozed | already_done | used | expired | invalid
create function public.apply_push_action(target_token_hash text, requested_action text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  token public.push_action_tokens%rowtype;
  message public.push_notification_outbox%rowtype;
begin
  select * into token
  from public.push_action_tokens
  where token_hash = target_token_hash
  for update;

  if not found or not (requested_action = any(token.actions)) then
    return 'invalid';
  end if;
  if token.expires_at <= now() then
    return 'expired';
  end if;
  if not exists (
    select 1 from public.household_members
    where household_id = token.household_id and user_id = token.user_id
  ) then
    return 'invalid';
  end if;

  if requested_action = 'done' then
    -- Completion is idempotent, so the same notification on another device
    -- can still be marked done after this one was used.
    if exists (
      select 1 from public.tasks as child
      where child.parent_task_id = token.task_id and child.household_id = token.household_id
    ) then
      return 'invalid';
    end if;
    insert into public.task_completions (household_id, task_id, occurrence_date, completed_by)
    values (token.household_id, token.task_id, token.occurrence_date, token.user_id)
    on conflict (task_id, occurrence_date) do nothing;
    update public.push_action_tokens set used_at = coalesce(used_at, now())
    where token_hash = token.token_hash;
    return 'done';
  end if;

  -- Snooze: at most once per delivered notification.
  if token.used_at is not null then
    return 'used';
  end if;
  update public.push_action_tokens set used_at = now()
  where token_hash = token.token_hash;

  if exists (
    select 1 from public.task_completions
    where task_id = token.task_id and occurrence_date = token.occurrence_date
  ) then
    return 'already_done';
  end if;

  select * into message
  from public.push_notification_outbox
  where id = token.outbox_id;
  if not found then
    return 'invalid';
  end if;

  -- Copy the whole row so columns added later (for example alert flags) carry
  -- over, then reset delivery state. The dispatcher already honours
  -- available_at, and push_message_is_current still discards the copy if the
  -- task is completed or rescheduled in the meantime.
  message.id := nextval(pg_get_serial_sequence('public.push_notification_outbox', 'id'));
  message.dedupe_key := regexp_replace(message.dedupe_key, ':snooze:[0-9]+$', '')
    || ':snooze:' || floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
  message.status := 'pending';
  message.attempts := 0;
  message.available_at := now() + interval '10 minutes';
  message.claimed_at := null;
  message.sent_at := null;
  message.last_error := null;
  message.created_at := now();

  insert into public.push_notification_outbox overriding system value
  values (message.*);

  return 'snoozed';
end;
$$;

revoke all on function public.push_action_context(bigint) from public, anon, authenticated;
revoke all on function public.apply_push_action(text, text) from public, anon, authenticated;
grant execute on function public.push_action_context(bigint) to service_role;
grant execute on function public.apply_push_action(text, text) to service_role;
