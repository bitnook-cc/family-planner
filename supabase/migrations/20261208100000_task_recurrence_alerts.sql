-- Richer task recurrence, task alerts (reminders merged into tasks) and chore rotation.
--
-- Contract (mirrored in src/features/responsibilities/recurrence.ts):
--   tasks.recurrence                'none' | 'daily' | 'weekdays' | 'weekly' | 'fortnightly' | 'monthly' | 'after_completion'
--   tasks.recurrence_weekdays       smallint[] 0=Sun..6=Sat for weekly/fortnightly; null/empty = weekday of the start date
--   tasks.recurrence_monthly        'date' (same day of month, clamped) | 'weekday' (same nth weekday, 5th = last)
--   tasks.recurrence_interval_days  1..365, only for after_completion: due N days after the last completion
--   tasks.alert                     root tasks with a due_time; chimes on the wall and pushes with alert = true
--   tasks.rotate_assignees          recurring roots with >= 2 profiles: one profile per occurrence, in profile order
-- The start date is due_date, or the household-local creation date for repeating tasks without a date.
-- Fortnights count from the Monday-based week of the start date.

-- ---------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------

alter table public.tasks drop constraint tasks_recurrence_check;
alter table public.tasks add constraint tasks_recurrence_check check (recurrence in (
  'none', 'daily', 'weekdays', 'weekly', 'fortnightly', 'monthly', 'after_completion'
));

alter table public.tasks
  add column recurrence_weekdays smallint[]
    check (recurrence_weekdays is null or recurrence_weekdays <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]),
  add column recurrence_monthly text not null default 'date'
    check (recurrence_monthly in ('date', 'weekday')),
  add column recurrence_interval_days smallint
    check (recurrence_interval_days between 1 and 365),
  add column alert boolean not null default false,
  add column rotate_assignees boolean not null default false;

alter table public.tasks
  add constraint tasks_interval_only_after_completion
    check ((recurrence = 'after_completion') = (recurrence_interval_days is not null)),
  add constraint tasks_alert_requires_root_time
    check (not alert or (parent_task_id is null and due_time is not null)),
  add constraint tasks_rotation_root_only
    check (not rotate_assignees or parent_task_id is null),
  add constraint tasks_subtask_schedule_inherited
    check (parent_task_id is null or (recurrence_weekdays is null and recurrence_monthly = 'date'));

grant insert (recurrence_weekdays, recurrence_monthly, recurrence_interval_days, alert, rotate_assignees)
  on public.tasks to authenticated;
grant update (recurrence_weekdays, recurrence_monthly, recurrence_interval_days, alert, rotate_assignees)
  on public.tasks to authenticated;

-- Push payload flag for alerted tasks (read by the push-notifications function).
alter table public.push_notification_outbox add column alert boolean not null default false;

-- ---------------------------------------------------------------------------
-- Pure schedule helpers
-- ---------------------------------------------------------------------------

-- Monday-based week number; only differences between two values are meaningful.
create function public.task_week_number(target_date date)
returns integer language sql immutable set search_path = public as $$
  select floor(((target_date - date '1970-01-01') + 3) / 7.0)::integer;
$$;

-- The nth (1-4) weekday of a month; 5 or more means the last such weekday.
create function public.task_nth_weekday_date(target_year integer, target_month integer, target_weekday integer, nth integer)
returns date language sql immutable set search_path = public as $$
  with month_bounds as (
    select make_date(target_year, target_month, 1) as first_day,
      (make_date(target_year, target_month, 1) + interval '1 month' - interval '1 day')::date as last_day
  ), first_match as (
    select first_day + ((target_weekday - extract(dow from first_day)::integer + 7) % 7) as first_date, last_day
    from month_bounds
  )
  select case when nth < 5 then first_date + (nth - 1) * 7
    else first_date + ((last_day - first_date) / 7) * 7 end
  from first_match;
$$;

-- The monthly occurrence inside the month containing in_month.
create function public.task_monthly_date(start_date date, rule_monthly text, in_month date)
returns date language sql immutable set search_path = public as $$
  select case when rule_monthly = 'weekday' then
    public.task_nth_weekday_date(
      extract(year from in_month)::integer, extract(month from in_month)::integer,
      extract(dow from start_date)::integer, ceil(extract(day from start_date) / 7.0)::integer)
  else make_date(
      extract(year from in_month)::integer, extract(month from in_month)::integer,
      least(extract(day from start_date)::integer,
        extract(day from (make_date(extract(year from in_month)::integer, extract(month from in_month)::integer, 1)
          + interval '1 month' - interval '1 day'))::integer))
  end;
$$;

create function public.task_effective_weekdays(rule_weekdays smallint[], start_date date)
returns integer[] language sql immutable set search_path = public as $$
  select case when coalesce(cardinality(rule_weekdays), 0) = 0
    then array[extract(dow from start_date)::integer]
    else (select array_agg(distinct day::integer order by day::integer) from unnest(rule_weekdays) as weekday(day))
  end;
$$;

-- Whether an occurrence falls on target_date. For after_completion the single
-- occurrence is due N days after last_completed_on (or on the start date).
create function public.task_scheduled_on(
  rule_recurrence text, rule_weekdays smallint[], rule_monthly text, rule_interval_days smallint,
  start_date date, last_completed_on date, target_date date
) returns boolean language sql immutable set search_path = public as $$
  select case
    when rule_recurrence = 'after_completion' then target_date = case when last_completed_on is null
      then start_date else last_completed_on + coalesce(rule_interval_days, 1)::integer end
    when target_date < start_date then false
    when rule_recurrence = 'none' then target_date = start_date
    when rule_recurrence = 'daily' then true
    when rule_recurrence = 'weekdays' then extract(isodow from target_date) between 1 and 5
    when rule_recurrence = 'weekly' then
      extract(dow from target_date)::integer = any(public.task_effective_weekdays(rule_weekdays, start_date))
    when rule_recurrence = 'fortnightly' then
      extract(dow from target_date)::integer = any(public.task_effective_weekdays(rule_weekdays, start_date))
      and (public.task_week_number(target_date) - public.task_week_number(start_date)) % 2 = 0
    when rule_recurrence = 'monthly' then target_date = public.task_monthly_date(start_date, rule_monthly, target_date)
    else false
  end;
$$;

-- Occurrences of one weekday in [start_date, target_date), every 7 or 14 days.
create function public.task_count_weekday(start_date date, target_date date, target_weekday integer, step integer)
returns integer language sql immutable set search_path = public as $$
  with first_match as (
    select start_date + ((target_weekday - extract(dow from start_date)::integer + 7) % 7) as first_date
  ), aligned as (
    select case when step = 14
        and (public.task_week_number(first_date) - public.task_week_number(start_date)) % 2 <> 0
      then first_date + 7 else first_date end as first_date
    from first_match
  )
  select case when first_date < target_date then ((target_date - first_date - 1) / step) + 1 else 0 end
  from aligned;
$$;

-- Number of scheduled occurrences before target_date (the occurrence's index in
-- the schedule). after_completion uses the number of completed occurrences.
create function public.task_occurrence_index(
  rule_recurrence text, rule_weekdays smallint[], rule_monthly text,
  start_date date, target_date date, completed_before integer
) returns integer language sql immutable set search_path = public as $$
  select case
    when rule_recurrence = 'after_completion' then coalesce(completed_before, 0)
    when rule_recurrence = 'none' or target_date <= start_date then 0
    when rule_recurrence = 'daily' then target_date - start_date
    when rule_recurrence = 'weekdays' then (
      select sum(public.task_count_weekday(start_date, target_date, day, 7))::integer
      from generate_series(1, 5) as weekday(day))
    when rule_recurrence in ('weekly', 'fortnightly') then (
      select sum(public.task_count_weekday(start_date, target_date, day,
        case when rule_recurrence = 'weekly' then 7 else 14 end))::integer
      from unnest(public.task_effective_weekdays(rule_weekdays, start_date)) as weekday(day))
    when rule_recurrence = 'monthly' then
      (extract(year from target_date)::integer - extract(year from start_date)::integer) * 12
      + extract(month from target_date)::integer - extract(month from start_date)::integer
      + case when public.task_monthly_date(start_date, rule_monthly, target_date) < target_date then 1 else 0 end
    else 0
  end;
$$;

-- ---------------------------------------------------------------------------
-- Table-reading helpers
-- ---------------------------------------------------------------------------

-- Dates on which a root task's occurrence was complete (all leaves completed).
create function public.task_completed_occurrences(root_task_id uuid)
returns table (occurrence_date date) language sql stable set search_path = public as $$
  with leaves as (
    select child.id from public.tasks child where child.parent_task_id = root_task_id
    union all
    select root_task_id where not exists (select 1 from public.tasks child where child.parent_task_id = root_task_id)
  )
  select completion.occurrence_date
  from public.task_completions completion join leaves on leaves.id = completion.task_id
  group by completion.occurrence_date
  having count(*) = (select count(*) from leaves);
$$;

-- The profile on duty for one occurrence of a rotating task, or null when the
-- task does not rotate (then every assigned profile is responsible).
create function public.task_rotation_profile(root_task_id uuid, target_date date)
returns uuid language sql stable set search_path = public as $$
  with root as (
    select task.*, coalesce(task.due_date, (task.created_at at time zone household.timezone)::date) as start_date
    from public.tasks task join public.households household on household.id = task.household_id
    where task.id = root_task_id and task.parent_task_id is null
      and task.rotate_assignees and task.recurrence <> 'none'
  ), people as (
    select assignment.profile_id,
      row_number() over (order by profile.created_at, profile.id) - 1 as position,
      count(*) over () as total
    from public.task_profile_assignments assignment
    join public.profiles profile on profile.id = assignment.profile_id
    where assignment.task_id = root_task_id
  )
  select people.profile_id from root, people
  where people.total >= 2
    and people.position = public.task_occurrence_index(
      root.recurrence, root.recurrence_weekdays, root.recurrence_monthly, root.start_date, target_date,
      (select count(*)::integer from public.task_completed_occurrences(root_task_id) done
        where done.occurrence_date < target_date)) % people.total;
$$;

-- Whether a timed occurrence is due at the household-local date and time.
create function public.task_due_now(
  rule_recurrence text, rule_weekdays smallint[], rule_monthly text, rule_interval_days smallint,
  start_date date, due_time time, root_task_id uuid, local_date date, local_time time
) returns boolean language sql stable set search_path = public as $$
  select case
    when start_date is null or due_time is null then false
    when rule_recurrence = 'none' then start_date < local_date or (start_date = local_date and due_time <= local_time)
    when rule_recurrence = 'after_completion' then due_time <= local_time and (
      select case when max(done.occurrence_date) is null then start_date
        else max(done.occurrence_date) + coalesce(rule_interval_days, 1)::integer end
      from public.task_completed_occurrences(root_task_id) done) <= local_date
    else due_time <= local_time and public.task_scheduled_on(
      rule_recurrence, rule_weekdays, rule_monthly, rule_interval_days, start_date, null, local_date)
  end;
$$;

revoke all on function public.task_completed_occurrences(uuid) from public, anon;
revoke all on function public.task_rotation_profile(uuid, date) from public, anon;
revoke all on function public.task_due_now(text, smallint[], text, smallint, date, time, uuid, date, time) from public, anon;
grant execute on function public.task_completed_occurrences(uuid) to authenticated, service_role;
grant execute on function public.task_rotation_profile(uuid, date) to authenticated, service_role;
grant execute on function public.task_due_now(text, smallint[], text, smallint, date, time, uuid, date, time) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Notification targets and due pushes
-- ---------------------------------------------------------------------------

create or replace view public.task_notification_targets as
with leaves as (
  select leaf.id, leaf.household_id, leaf.title, coalesce(parent.id, leaf.id) as root_id,
    coalesce(parent.due_date, leaf.due_date,
      case when coalesce(parent.recurrence, leaf.recurrence) <> 'none'
      then (coalesce(parent.created_at, leaf.created_at) at time zone h.timezone)::date end) as due_date,
    coalesce(parent.due_time, leaf.due_time) as due_time,
    coalesce(parent.recurrence, leaf.recurrence) as recurrence,
    case when leaf.assignment_mode = 'inherit' then parent.id else leaf.id end as assignment_id,
    coalesce(parent.recurrence_weekdays, leaf.recurrence_weekdays) as recurrence_weekdays,
    coalesce(parent.recurrence_monthly, leaf.recurrence_monthly) as recurrence_monthly,
    coalesce(parent.recurrence_interval_days, leaf.recurrence_interval_days) as recurrence_interval_days,
    coalesce(parent.alert, leaf.alert) as alert,
    coalesce(parent.rotate_assignees, leaf.rotate_assignees) as rotate_assignees
  from public.tasks leaf left join public.tasks parent on parent.id = leaf.parent_task_id
  join public.households h on h.id = leaf.household_id
  where not exists (select 1 from public.tasks child where child.parent_task_id = leaf.id)
), effective as (
  select leaf.*, assignment.profile_id, profile.linked_user_id
  from leaves leaf left join public.task_profile_assignments assignment on assignment.task_id = leaf.assignment_id
  left join public.profiles profile on profile.id = assignment.profile_id
)
select distinct effective.id as task_id, effective.household_id, effective.title, effective.root_id,
  effective.due_date, effective.due_time, effective.recurrence,
  coalesce(effective.linked_user_id, member.user_id) as recipient_user_id,
  effective.profile_id is null as household_wide,
  effective.recurrence_weekdays, effective.recurrence_monthly, effective.recurrence_interval_days,
  effective.alert, effective.rotate_assignees, effective.profile_id, effective.assignment_id
from effective left join public.household_members member
  on effective.linked_user_id is null and member.household_id = effective.household_id;
revoke all on public.task_notification_targets from anon, authenticated;
grant select on public.task_notification_targets to service_role;

-- A rotating task only notifies the profile on duty for that occurrence.
create function public.task_target_on_duty(
  rotate boolean, root_task_id uuid, assignment_id uuid, profile_id uuid, occurrence_date date
) returns boolean language sql stable set search_path = public as $$
  select not rotate or assignment_id is distinct from root_task_id
    or coalesce(public.task_rotation_profile(root_task_id, occurrence_date) = profile_id, true);
$$;
revoke all on function public.task_target_on_duty(boolean, uuid, uuid, uuid, date) from public, anon;
grant execute on function public.task_target_on_duty(boolean, uuid, uuid, uuid, date) to authenticated, service_role;

create or replace function public.enqueue_due_task_notifications(target_household_id uuid default null)
returns integer language plpgsql security definer set search_path = public as $$
declare inserted_count integer;
begin
  with clock as (
    select target.*, (now() at time zone h.timezone)::date local_date,
      (now() at time zone h.timezone)::time local_time
    from public.task_notification_targets target join public.households h on h.id = target.household_id
    where (target_household_id is null or target.household_id = target_household_id)
      and target.due_time is not null and target.due_date is not null
  ), due as (
    select clock.*, case when recurrence = 'none' then due_date else local_date end occurrence_date
    from clock
    where public.task_due_now(recurrence, recurrence_weekdays, recurrence_monthly, recurrence_interval_days,
      due_date, due_time, root_id, local_date, local_time)
  ), inserted as (
    insert into public.push_notification_outbox (household_id, recipient_user_id, task_id, kind, occurrence_date, title, body, target_url, dedupe_key, alert)
    select due.household_id, due.recipient_user_id, due.task_id,
      case when household_wide then 'household_task_due' else 'task_due' end, due.occurrence_date,
      case when due.alert then 'Reminder' else 'Task due' end, due.title, '/tasks?task=' || due.task_id,
      'leaf:' || due.task_id || ':due:' || due.occurrence_date || ':' || due.recipient_user_id,
      due.alert
    from due where not exists (select 1 from public.task_completions c where c.task_id = due.task_id and c.occurrence_date = due.occurrence_date)
      and public.task_target_on_duty(due.rotate_assignees, due.root_id, due.assignment_id, due.profile_id, due.occurrence_date)
      and exists (select 1 from public.push_subscriptions s where s.household_id = due.household_id and s.user_id = due.recipient_user_id and s.enabled
        and ((due.household_wide and s.household_tasks) or (not due.household_wide and s.task_due)))
    on conflict (dedupe_key) do nothing returning 1
  ) select count(*) into inserted_count from inserted;
  return inserted_count;
end;
$$;
revoke all on function public.enqueue_due_task_notifications(uuid) from public;
grant execute on function public.enqueue_due_task_notifications(uuid) to service_role;

create or replace function public.push_message_is_current(message_id bigint)
returns boolean language sql security definer set search_path = public as $$
  select exists (
    select 1 from public.push_notification_outbox message
    join public.task_notification_targets target on (target.task_id = message.task_id or (message.kind = 'task_assigned' and target.root_id = message.task_id))
      and target.household_id = message.household_id and target.recipient_user_id = message.recipient_user_id
    join public.households h on h.id = target.household_id
    where message.id = message_id
      and (message.kind = 'task_assigned' or (
        ((message.kind = 'household_task_due') = target.household_wide)
        and (case when target.recurrence = 'none' then target.due_date
          else (now() at time zone h.timezone)::date end) = message.occurrence_date
        and public.task_due_now(target.recurrence, target.recurrence_weekdays, target.recurrence_monthly,
          target.recurrence_interval_days, target.due_date, target.due_time, target.root_id,
          (now() at time zone h.timezone)::date, (now() at time zone h.timezone)::time)
        and public.task_target_on_duty(target.rotate_assignees, target.root_id, target.assignment_id,
          target.profile_id, message.occurrence_date)
        and not exists (select 1 from public.task_completions c where c.task_id = target.task_id and c.occurrence_date = message.occurrence_date)
      ))
  );
$$;
revoke all on function public.push_message_is_current(bigint) from public;
grant execute on function public.push_message_is_current(bigint) to service_role;

-- ---------------------------------------------------------------------------
-- Save RPCs: same arguments as before plus the new rule fields (all defaulted,
-- so existing positional callers keep working).
-- ---------------------------------------------------------------------------

drop function public.create_task_command(uuid, uuid, text, text, date, time, text, uuid[], jsonb);
drop function public.create_task_with_assignments(uuid, text, text, date, time, text, uuid[], jsonb);
drop function public.update_task_with_assignments(uuid, uuid, text, text, date, time, text, uuid[], jsonb);

-- Validates and normalises the rule fields; raises on invalid input.
create function public.task_rule_check(
  task_recurrence text, task_recurrence_interval_days smallint, task_recurrence_monthly text
) returns void language plpgsql immutable set search_path = public as $$
begin
  if task_recurrence = 'after_completion' and task_recurrence_interval_days is null then
    raise exception 'Repeat-after-completion needs a number of days' using errcode = '22023';
  end if;
  if coalesce(task_recurrence_monthly, 'date') not in ('date', 'weekday') then
    raise exception 'Invalid monthly repeat mode' using errcode = '22023';
  end if;
end;
$$;

create function public.create_task_with_assignments(
  target_household_id uuid,
  task_title text,
  task_notes text,
  task_due_date date,
  task_due_time time,
  task_recurrence text,
  assigned_profile_ids uuid[] default '{}',
  task_subtasks jsonb default '[]'::jsonb,
  task_recurrence_weekdays smallint[] default null,
  task_recurrence_monthly text default 'date',
  task_recurrence_interval_days smallint default null,
  task_alert boolean default false,
  task_rotate_assignees boolean default false
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  new_task_id uuid;
  new_subtask_id uuid;
  requested_profile_count integer;
  valid_profile_count integer;
  subtask jsonb;
  subtask_mode text;
  subtask_position integer := 0;
  subtask_profile_ids uuid[];
begin
  if not public.is_household_adult(target_household_id) then
    raise exception 'Household adult access is required' using errcode = '42501';
  end if;
  if jsonb_typeof(coalesce(task_subtasks, '[]'::jsonb)) <> 'array' then
    raise exception 'Task subtasks must be an array' using errcode = '22023';
  end if;
  perform public.task_rule_check(task_recurrence, task_recurrence_interval_days, task_recurrence_monthly);

  select count(distinct profile_id) into requested_profile_count
  from unnest(coalesce(assigned_profile_ids, '{}'::uuid[])) as requested(profile_id);
  select count(*) into valid_profile_count
  from public.profiles
  where household_id = target_household_id
    and id = any(coalesce(assigned_profile_ids, '{}'::uuid[]));
  if requested_profile_count <> valid_profile_count then
    raise exception 'A task profile is outside this household' using errcode = '22023';
  end if;

  insert into public.tasks (
    household_id, title, notes, due_date, due_time, recurrence,
    recurrence_weekdays, recurrence_monthly, recurrence_interval_days, alert, rotate_assignees,
    assignment_mode, created_by
  ) values (
    target_household_id, trim(task_title), nullif(trim(task_notes), ''),
    task_due_date, task_due_time, task_recurrence,
    case when task_recurrence in ('weekly', 'fortnightly') and cardinality(task_recurrence_weekdays) > 0
      then task_recurrence_weekdays end,
    case when task_recurrence = 'monthly' then coalesce(task_recurrence_monthly, 'date') else 'date' end,
    case when task_recurrence = 'after_completion' then task_recurrence_interval_days end,
    coalesce(task_alert, false) and task_due_time is not null,
    coalesce(task_rotate_assignees, false) and task_recurrence <> 'none'
      and cardinality(coalesce(assigned_profile_ids, '{}'::uuid[])) >= 2,
    case when cardinality(coalesce(assigned_profile_ids, '{}'::uuid[])) > 0
      then 'explicit' else 'household' end,
    auth.uid()
  ) returning id into new_task_id;

  insert into public.task_profile_assignments (household_id, task_id, profile_id)
  select target_household_id, new_task_id, profile_id
  from unnest(coalesce(assigned_profile_ids, '{}'::uuid[])) as requested(profile_id);

  for subtask in select value from jsonb_array_elements(coalesce(task_subtasks, '[]'::jsonb))
  loop
    subtask_mode := coalesce(subtask->>'assignmentMode', 'inherit');
    if subtask_mode not in ('inherit', 'household', 'explicit') then
      raise exception 'Invalid subtask assignment mode' using errcode = '22023';
    end if;
    select coalesce(array_agg(value::uuid), '{}'::uuid[]) into subtask_profile_ids
    from jsonb_array_elements_text(coalesce(subtask->'profileIds', '[]'::jsonb)) as profile(value);
    select count(distinct profile_id) into requested_profile_count
    from unnest(subtask_profile_ids) as requested(profile_id);
    select count(*) into valid_profile_count
    from public.profiles
    where household_id = target_household_id and id = any(subtask_profile_ids);
    if requested_profile_count <> valid_profile_count then
      raise exception 'A subtask profile is outside this household' using errcode = '22023';
    end if;
    if subtask_mode = 'explicit' and cardinality(subtask_profile_ids) = 0 then
      raise exception 'Explicit subtask assignments require a profile' using errcode = '22023';
    end if;

    insert into public.tasks (
      household_id, parent_task_id, title, recurrence, assignment_mode,
      position, created_by
    ) values (
      target_household_id, new_task_id, trim(subtask->>'title'), 'none',
      subtask_mode, subtask_position, auth.uid()
    ) returning id into new_subtask_id;

    if subtask_mode = 'explicit' then
      insert into public.task_profile_assignments (household_id, task_id, profile_id)
      select target_household_id, new_subtask_id, profile_id
      from unnest(subtask_profile_ids) as requested(profile_id);
    end if;
    subtask_position := subtask_position + 1;
  end loop;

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
  assigned_profile_ids uuid[] default '{}',
  task_subtasks jsonb default '[]'::jsonb,
  task_recurrence_weekdays smallint[] default null,
  task_recurrence_monthly text default 'date',
  task_recurrence_interval_days smallint default null,
  task_alert boolean default false,
  task_rotate_assignees boolean default false
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  requested_profile_count integer;
  valid_profile_count integer;
  subtask jsonb;
  subtask_id uuid;
  subtask_mode text;
  subtask_position integer := 0;
  subtask_profile_ids uuid[];
begin
  if not public.is_household_adult(target_household_id) then
    raise exception 'Household adult access is required' using errcode = '42501';
  end if;
  if jsonb_typeof(coalesce(task_subtasks, '[]'::jsonb)) <> 'array' then
    raise exception 'Task subtasks must be an array' using errcode = '22023';
  end if;
  perform public.task_rule_check(task_recurrence, task_recurrence_interval_days, task_recurrence_monthly);
  if exists (
    select 1 from jsonb_array_elements(coalesce(task_subtasks, '[]'::jsonb)) as item
    where item ? 'id'
      and not exists (
        select 1 from public.tasks as existing
        where existing.id = (item->>'id')::uuid
          and existing.household_id = target_household_id
          and existing.parent_task_id = target_task_id
      )
  ) then
    raise exception 'A subtask does not belong to this task' using errcode = '22023';
  end if;

  select count(distinct profile_id) into requested_profile_count
  from unnest(coalesce(assigned_profile_ids, '{}'::uuid[])) as requested(profile_id);
  select count(*) into valid_profile_count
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
      recurrence_weekdays = case when task_recurrence in ('weekly', 'fortnightly')
        and cardinality(task_recurrence_weekdays) > 0 then task_recurrence_weekdays end,
      recurrence_monthly = case when task_recurrence = 'monthly'
        then coalesce(task_recurrence_monthly, 'date') else 'date' end,
      recurrence_interval_days = case when task_recurrence = 'after_completion'
        then task_recurrence_interval_days end,
      alert = coalesce(task_alert, false) and task_due_time is not null,
      rotate_assignees = coalesce(task_rotate_assignees, false) and task_recurrence <> 'none'
        and cardinality(coalesce(assigned_profile_ids, '{}'::uuid[])) >= 2,
      assignment_mode = case when cardinality(coalesce(assigned_profile_ids, '{}'::uuid[])) > 0
        then 'explicit' else 'household' end,
      updated_at = now()
  where household_id = target_household_id
    and id = target_task_id
    and parent_task_id is null;
  if not found then
    raise exception 'Root task not found' using errcode = 'P0002';
  end if;

  delete from public.task_profile_assignments
  where household_id = target_household_id and task_id = target_task_id
    and profile_id <> all(coalesce(assigned_profile_ids, '{}'::uuid[]));
  insert into public.task_profile_assignments (household_id, task_id, profile_id)
  select target_household_id, target_task_id, profile_id
  from unnest(coalesce(assigned_profile_ids, '{}'::uuid[])) as requested(profile_id)
  on conflict (task_id, profile_id) do nothing;

  delete from public.tasks as existing
  where existing.household_id = target_household_id
    and existing.parent_task_id = target_task_id
    and existing.id not in (
      select (item->>'id')::uuid
      from jsonb_array_elements(coalesce(task_subtasks, '[]'::jsonb)) as item
      where item ? 'id'
    );

  for subtask in select value from jsonb_array_elements(coalesce(task_subtasks, '[]'::jsonb))
  loop
    subtask_mode := coalesce(subtask->>'assignmentMode', 'inherit');
    if subtask_mode not in ('inherit', 'household', 'explicit') then
      raise exception 'Invalid subtask assignment mode' using errcode = '22023';
    end if;
    select coalesce(array_agg(value::uuid), '{}'::uuid[]) into subtask_profile_ids
    from jsonb_array_elements_text(coalesce(subtask->'profileIds', '[]'::jsonb)) as profile(value);
    select count(distinct profile_id) into requested_profile_count
    from unnest(subtask_profile_ids) as requested(profile_id);
    select count(*) into valid_profile_count
    from public.profiles
    where household_id = target_household_id and id = any(subtask_profile_ids);
    if requested_profile_count <> valid_profile_count then
      raise exception 'A subtask profile is outside this household' using errcode = '22023';
    end if;
    if subtask_mode = 'explicit' and cardinality(subtask_profile_ids) = 0 then
      raise exception 'Explicit subtask assignments require a profile' using errcode = '22023';
    end if;

    if subtask ? 'id' then
      subtask_id := (subtask->>'id')::uuid;
      update public.tasks
      set title = trim(subtask->>'title'),
          assignment_mode = subtask_mode,
          position = subtask_position,
          updated_at = now()
      where household_id = target_household_id
        and id = subtask_id
        and parent_task_id = target_task_id;
    else
      insert into public.tasks (
        household_id, parent_task_id, title, recurrence, assignment_mode,
        position, created_by
      ) values (
        target_household_id, target_task_id, trim(subtask->>'title'), 'none',
        subtask_mode, subtask_position, auth.uid()
      ) returning id into subtask_id;
    end if;

    delete from public.task_profile_assignments
    where household_id = target_household_id and task_id = subtask_id
      and (subtask_mode <> 'explicit' or profile_id <> all(subtask_profile_ids));
    if subtask_mode = 'explicit' then
      insert into public.task_profile_assignments (household_id, task_id, profile_id)
      select target_household_id, subtask_id, profile_id
      from unnest(subtask_profile_ids) as requested(profile_id)
      on conflict (task_id, profile_id) do nothing;
    end if;
    subtask_position := subtask_position + 1;
  end loop;
end;
$$;

create function public.create_task_command(
  target_household_id uuid, operation_id uuid, task_title text, task_notes text,
  task_due_date date, task_due_time time, task_recurrence text, assigned_profile_ids uuid[], task_subtasks jsonb,
  task_recurrence_weekdays smallint[] default null,
  task_recurrence_monthly text default 'date',
  task_recurrence_interval_days smallint default null,
  task_alert boolean default false,
  task_rotate_assignees boolean default false
) returns uuid language plpgsql security invoker set search_path = public as $$
declare result uuid;
begin
  if not public.is_household_adult(target_household_id) then raise exception 'Household access required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(target_household_id::text || operation_id::text, 0));
  select result_id into result from public.mutation_receipts r
    where r.household_id = target_household_id and r.operation_id = create_task_command.operation_id;
  if result is not null then return result; end if;
  result := public.create_task_with_assignments(target_household_id, task_title, task_notes,
    task_due_date, task_due_time, task_recurrence, assigned_profile_ids, task_subtasks,
    task_recurrence_weekdays, task_recurrence_monthly, task_recurrence_interval_days,
    task_alert, task_rotate_assignees);
  insert into public.mutation_receipts values (target_household_id, operation_id, auth.uid(), result, now());
  return result;
end;
$$;

revoke all on function public.task_rule_check(text, smallint, text) from public, anon;
grant execute on function public.task_rule_check(text, smallint, text) to authenticated;
revoke all on function public.create_task_with_assignments(
  uuid, text, text, date, time, text, uuid[], jsonb, smallint[], text, smallint, boolean, boolean
) from public;
revoke all on function public.update_task_with_assignments(
  uuid, uuid, text, text, date, time, text, uuid[], jsonb, smallint[], text, smallint, boolean, boolean
) from public;
revoke all on function public.create_task_command(
  uuid, uuid, text, text, date, time, text, uuid[], jsonb, smallint[], text, smallint, boolean, boolean
) from public;
grant execute on function public.create_task_with_assignments(
  uuid, text, text, date, time, text, uuid[], jsonb, smallint[], text, smallint, boolean, boolean
) to authenticated;
grant execute on function public.update_task_with_assignments(
  uuid, uuid, text, text, date, time, text, uuid[], jsonb, smallint[], text, smallint, boolean, boolean
) to authenticated;
grant execute on function public.create_task_command(
  uuid, uuid, text, text, date, time, text, uuid[], jsonb, smallint[], text, smallint, boolean, boolean
) to authenticated;

-- ---------------------------------------------------------------------------
-- Reminders become alerted tasks. The old tables are kept (renamed) so no data
-- is lost, but the app no longer reads or writes them.
-- ---------------------------------------------------------------------------

alter table public.task_profile_assignments disable trigger enqueue_task_assignment_push;

insert into public.tasks (
  id, household_id, title, notes, due_date, due_time, recurrence, alert,
  assignment_mode, created_by, created_at, updated_at
)
select reminder.id, reminder.household_id, reminder.title, reminder.notes, reminder.starts_on,
  reminder.reminder_time, reminder.recurrence, true,
  case when exists (select 1 from public.reminder_profile_assignments assignment where assignment.reminder_id = reminder.id)
    then 'explicit' else 'household' end,
  reminder.created_by, reminder.created_at, reminder.updated_at
from public.reminders reminder
on conflict (id) do nothing;

insert into public.task_profile_assignments (household_id, task_id, profile_id, created_at)
select assignment.household_id, assignment.reminder_id, assignment.profile_id, assignment.created_at
from public.reminder_profile_assignments assignment
join public.tasks task on task.id = assignment.reminder_id and task.alert
on conflict (task_id, profile_id) do nothing;

insert into public.task_completions (household_id, task_id, occurrence_date, completed_by, completed_at)
select ack.household_id, ack.reminder_id, ack.occurrence_date, ack.acknowledged_by, ack.acknowledged_at
from public.reminder_acknowledgements ack
join public.tasks task on task.id = ack.reminder_id and task.alert
on conflict (task_id, occurrence_date) do nothing;

alter table public.task_profile_assignments enable trigger enqueue_task_assignment_push;

drop function public.save_reminder_command(uuid, uuid, uuid, text, text, date, time, text, uuid[]);

alter publication supabase_realtime drop table
  public.reminders, public.reminder_profile_assignments, public.reminder_acknowledgements;
alter table public.reminders rename to reminders_legacy;
alter table public.reminder_profile_assignments rename to reminder_profile_assignments_legacy;
alter table public.reminder_acknowledgements rename to reminder_acknowledgements_legacy;
revoke all on public.reminders_legacy, public.reminder_profile_assignments_legacy,
  public.reminder_acknowledgements_legacy from anon, authenticated;

comment on table public.reminders_legacy is
  'Retired 2026-12-08: reminders were copied into tasks (alert = true). Kept read-only for recovery.';
comment on column public.tasks.alert is
  'Chimes full-screen on the wall display and sends a high-priority push when the occurrence is due and not done.';
comment on column public.tasks.rotate_assignees is
  'Assigned profiles take turns per occurrence, in profile created_at order (see task_rotation_profile).';
comment on column public.push_notification_outbox.alert is
  'True for alerted tasks: deliver as a high-priority, interaction-required notification.';
