create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  user_id uuid not null,
  endpoint text not null unique check (char_length(endpoint) between 20 and 4096),
  p256dh_key text not null check (char_length(p256dh_key) between 20 and 512),
  auth_key text not null check (char_length(auth_key) between 8 and 256),
  user_agent text check (user_agent is null or char_length(user_agent) <= 1000),
  task_assignments boolean not null default true,
  task_due boolean not null default true,
  household_tasks boolean not null default false,
  enabled boolean not null default true,
  failure_count integer not null default 0 check (failure_count >= 0),
  last_success_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (household_id, user_id)
    references public.household_members(household_id, user_id) on delete cascade
);

create table public.push_notification_outbox (
  id bigint generated always as identity primary key,
  household_id uuid not null references public.households(id) on delete cascade,
  recipient_user_id uuid not null,
  task_id uuid not null,
  kind text not null check (kind in ('task_assigned', 'task_due', 'household_task_due')),
  occurrence_date date,
  title text not null check (char_length(title) between 1 and 160),
  body text not null check (char_length(body) between 1 and 500),
  target_url text not null check (target_url ~ '^/'),
  dedupe_key text not null unique check (char_length(dedupe_key) between 1 and 500),
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'sent', 'discarded')),
  attempts integer not null default 0 check (attempts >= 0),
  available_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  foreign key (household_id, recipient_user_id)
    references public.household_members(household_id, user_id) on delete cascade,
  foreign key (task_id, household_id)
    references public.tasks(id, household_id) on delete cascade
);

create index push_subscriptions_user_enabled
  on public.push_subscriptions (user_id, enabled);
create index push_outbox_pending
  on public.push_notification_outbox (status, available_at, id)
  where status = 'pending';
create index push_outbox_household_created
  on public.push_notification_outbox (household_id, created_at desc);

alter table public.push_subscriptions enable row level security;
alter table public.push_notification_outbox enable row level security;

revoke all on public.push_subscriptions, public.push_notification_outbox
  from anon, authenticated;
grant all on public.push_subscriptions, public.push_notification_outbox to service_role;
grant usage, select on sequence public.push_notification_outbox_id_seq to service_role;

create function public.create_task_with_assignments(
  target_household_id uuid,
  task_title text,
  task_notes text,
  task_due_date date,
  task_due_time time,
  task_recurrence text,
  assigned_profile_ids uuid[] default '{}'
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  new_task_id uuid;
  requested_profile_count integer;
  valid_profile_count integer;
begin
  if not public.is_household_adult(target_household_id) then
    raise exception 'Household adult access is required' using errcode = '42501';
  end if;

  select count(distinct profile_id)
  into requested_profile_count
  from unnest(coalesce(assigned_profile_ids, '{}'::uuid[])) as requested(profile_id);

  select count(*)
  into valid_profile_count
  from public.profiles
  where household_id = target_household_id
    and id = any(coalesce(assigned_profile_ids, '{}'::uuid[]));

  if requested_profile_count <> valid_profile_count then
    raise exception 'A task profile is outside this household' using errcode = '22023';
  end if;

  insert into public.tasks (
    household_id,
    title,
    notes,
    due_date,
    due_time,
    recurrence,
    created_by
  )
  values (
    target_household_id,
    trim(task_title),
    nullif(trim(task_notes), ''),
    task_due_date,
    task_due_time,
    task_recurrence,
    auth.uid()
  )
  returning id into new_task_id;

  insert into public.task_profile_assignments (household_id, task_id, profile_id)
  select target_household_id, new_task_id, profile_id
  from unnest(coalesce(assigned_profile_ids, '{}'::uuid[])) as requested(profile_id);

  return new_task_id;
end;
$$;

create function public.update_task_with_assignments(
  target_household_id uuid,
  target_task_id uuid,
  task_title text,
  task_notes text,
  task_due_date date,
  task_due_time time,
  task_recurrence text,
  assigned_profile_ids uuid[] default '{}'
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  requested_profile_count integer;
  valid_profile_count integer;
begin
  if not public.is_household_adult(target_household_id) then
    raise exception 'Household adult access is required' using errcode = '42501';
  end if;

  select count(distinct profile_id)
  into requested_profile_count
  from unnest(coalesce(assigned_profile_ids, '{}'::uuid[])) as requested(profile_id);

  select count(*)
  into valid_profile_count
  from public.profiles
  where household_id = target_household_id
    and id = any(coalesce(assigned_profile_ids, '{}'::uuid[]));

  if requested_profile_count <> valid_profile_count then
    raise exception 'A task profile is outside this household' using errcode = '22023';
  end if;

  update public.tasks
  set title = trim(task_title),
      notes = nullif(trim(task_notes), ''),
      due_date = task_due_date,
      due_time = task_due_time,
      recurrence = task_recurrence,
      updated_at = now()
  where household_id = target_household_id
    and id = target_task_id;

  if not found then
    raise exception 'Task not found' using errcode = 'P0002';
  end if;

  delete from public.task_profile_assignments
  where household_id = target_household_id
    and task_id = target_task_id;

  insert into public.task_profile_assignments (household_id, task_id, profile_id)
  select target_household_id, target_task_id, profile_id
  from unnest(coalesce(assigned_profile_ids, '{}'::uuid[])) as requested(profile_id);
end;
$$;

revoke all on function public.create_task_with_assignments(
  uuid, text, text, date, time, text, uuid[]
) from public;
revoke all on function public.update_task_with_assignments(
  uuid, uuid, text, text, date, time, text, uuid[]
) from public;
grant execute on function public.create_task_with_assignments(
  uuid, text, text, date, time, text, uuid[]
) to authenticated;
grant execute on function public.update_task_with_assignments(
  uuid, uuid, text, text, date, time, text, uuid[]
) to authenticated;

create function public.enqueue_task_assignment_notification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  assigned_profile public.profiles%rowtype;
  assigned_task public.tasks%rowtype;
  recipient_id uuid;
begin
  select * into assigned_profile
  from public.profiles
  where id = new.profile_id
    and household_id = new.household_id;

  select * into assigned_task
  from public.tasks
  where id = new.task_id
    and household_id = new.household_id;

  for recipient_id in
    select distinct candidate.user_id
    from (
      select assigned_profile.linked_user_id as user_id
      where assigned_profile.linked_user_id is not null

      union all

      select household_user.user_id
      from public.household_members as household_user
      where assigned_profile.linked_user_id is null
        and household_user.household_id = new.household_id
    ) as candidate
    where candidate.user_id is not null
      and exists (
        select 1
        from public.push_subscriptions as subscription
        where subscription.household_id = new.household_id
          and subscription.user_id = candidate.user_id
          and subscription.enabled
          and subscription.task_assignments
      )
  loop
    insert into public.push_notification_outbox (
      household_id,
      recipient_user_id,
      task_id,
      kind,
      title,
      body,
      target_url,
      dedupe_key
    )
    values (
      new.household_id,
      recipient_id,
      new.task_id,
      'task_assigned',
      'New task assignment',
      assigned_task.title,
      '/tasks?task=' || new.task_id::text,
      'task:' || new.task_id::text || ':assigned:' || recipient_id::text
    )
    on conflict (dedupe_key) do nothing;
  end loop;

  return new;
end;
$$;

create trigger enqueue_task_assignment_push
after insert on public.task_profile_assignments
for each row execute function public.enqueue_task_assignment_notification();

revoke all on function public.enqueue_task_assignment_notification() from public;

create function public.enqueue_due_task_notifications(
  target_household_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  inserted_count integer;
begin
  with task_clock as (
    select
      task.*,
      (clock_timestamp() at time zone household.timezone)::date as local_date,
      (clock_timestamp() at time zone household.timezone)::time as local_time
    from public.tasks as task
    join public.households as household on household.id = task.household_id
    where target_household_id is null or task.household_id = target_household_id
  ),
  due_task as (
    select
      task_clock.*,
      case
        when recurrence = 'none' then due_date
        else local_date
      end as occurrence_date
    from task_clock
    where due_time is not null
      and (
        (
          recurrence = 'none'
          and due_date is not null
          and due_date <= local_date
          and (due_date < local_date or due_time <= local_time)
        )
        or (
          recurrence = 'daily'
          and coalesce(due_date, local_date) <= local_date
          and due_time <= local_time
        )
        or (
          recurrence = 'weekdays'
          and coalesce(due_date, local_date) <= local_date
          and extract(isodow from local_date) between 1 and 5
          and due_time <= local_time
        )
        or (
          recurrence = 'weekly'
          and due_date is not null
          and due_date <= local_date
          and extract(isodow from due_date) = extract(isodow from local_date)
          and due_time <= local_time
        )
      )
  ),
  incomplete_task as (
    select due_task.*
    from due_task
    where not exists (
      select 1
      from public.task_completions as completion
      where completion.task_id = due_task.id
        and completion.occurrence_date = due_task.occurrence_date
    )
  ),
  assigned_recipient as (
    select distinct
      task.household_id,
      task.id as task_id,
      task.title as task_title,
      task.occurrence_date,
      coalesce(profile.linked_user_id, household_user.user_id) as recipient_user_id,
      false as household_wide
    from incomplete_task as task
    join public.task_profile_assignments as assignment
      on assignment.task_id = task.id
      and assignment.household_id = task.household_id
    join public.profiles as profile
      on profile.id = assignment.profile_id
      and profile.household_id = assignment.household_id
    left join public.household_members as household_user
      on profile.linked_user_id is null
      and household_user.household_id = task.household_id
  ),
  household_recipient as (
    select
      task.household_id,
      task.id as task_id,
      task.title as task_title,
      task.occurrence_date,
      household_user.user_id as recipient_user_id,
      true as household_wide
    from incomplete_task as task
    join public.household_members as household_user
      on household_user.household_id = task.household_id
    where not exists (
      select 1
      from public.task_profile_assignments as assignment
      where assignment.task_id = task.id
        and assignment.household_id = task.household_id
    )
  ),
  recipient as (
    select * from assigned_recipient where recipient_user_id is not null
    union
    select * from household_recipient
  ),
  inserted as (
    insert into public.push_notification_outbox (
      household_id,
      recipient_user_id,
      task_id,
      kind,
      occurrence_date,
      title,
      body,
      target_url,
      dedupe_key
    )
    select
      recipient.household_id,
      recipient.recipient_user_id,
      recipient.task_id,
      case when recipient.household_wide then 'household_task_due' else 'task_due' end,
      recipient.occurrence_date,
      case when recipient.household_wide then 'Household task due' else 'Task due' end,
      recipient.task_title,
      '/tasks?task=' || recipient.task_id::text,
      'task:' || recipient.task_id::text || ':due:' || recipient.occurrence_date::text || ':' || recipient.recipient_user_id::text
    from recipient
    where exists (
      select 1
      from public.push_subscriptions as subscription
      where subscription.household_id = recipient.household_id
        and subscription.user_id = recipient.recipient_user_id
        and subscription.enabled
        and (
          (recipient.household_wide and subscription.household_tasks)
          or (not recipient.household_wide and subscription.task_due)
        )
    )
    on conflict (dedupe_key) do nothing
    returning 1
  )
  select count(*) into inserted_count from inserted;

  return inserted_count;
end;
$$;

create function public.claim_push_notifications(
  batch_size integer default 50,
  target_household_id uuid default null
)
returns setof public.push_notification_outbox
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.push_notification_outbox
  where status in ('sent', 'discarded')
    and created_at < now() - interval '30 days';

  update public.push_notification_outbox
  set status = 'pending',
      claimed_at = null,
      available_at = now()
  where status = 'processing'
    and claimed_at < now() - interval '5 minutes';

  return query
  with claimed as (
    select outbox.id
    from public.push_notification_outbox as outbox
    where outbox.status = 'pending'
      and outbox.available_at <= now()
      and (target_household_id is null or outbox.household_id = target_household_id)
    order by outbox.id
    for update skip locked
    limit least(greatest(batch_size, 1), 100)
  )
  update public.push_notification_outbox as outbox
  set status = 'processing',
      claimed_at = now(),
      attempts = outbox.attempts + 1
  from claimed
  where outbox.id = claimed.id
  returning outbox.*;
end;
$$;

revoke all on function public.enqueue_due_task_notifications(uuid) from public;
revoke all on function public.claim_push_notifications(integer, uuid) from public;
grant execute on function public.enqueue_due_task_notifications(uuid) to service_role;
grant execute on function public.claim_push_notifications(integer, uuid) to service_role;

comment on table public.push_subscriptions is
  'Per-account, per-device standards-based Web Push subscriptions. Only Edge Functions can access endpoint key material.';
comment on table public.push_notification_outbox is
  'Durable, deduplicated push messages claimed and delivered by the push-notifications Edge Function.';
