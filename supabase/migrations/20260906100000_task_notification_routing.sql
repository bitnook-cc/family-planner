-- Effective assignments belong to actionable leaves; compound roots derive progress.
create view public.task_notification_targets as
with leaves as (
  select leaf.id, leaf.household_id, leaf.title, coalesce(parent.id, leaf.id) as root_id,
    coalesce(parent.due_date, leaf.due_date,
      case when coalesce(parent.recurrence, leaf.recurrence) <> 'none'
      then (coalesce(parent.created_at, leaf.created_at) at time zone h.timezone)::date end) as due_date,
    coalesce(parent.due_time, leaf.due_time) as due_time,
    coalesce(parent.recurrence, leaf.recurrence) as recurrence,
    case when leaf.assignment_mode = 'inherit' then parent.id else leaf.id end as assignment_id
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
  effective.profile_id is null as household_wide
from effective left join public.household_members member
  on effective.linked_user_id is null and member.household_id = effective.household_id;
revoke all on public.task_notification_targets from anon, authenticated;
grant select on public.task_notification_targets to service_role;

create or replace function public.enqueue_due_task_notifications(target_household_id uuid default null)
returns integer language plpgsql security definer set search_path = public as $$
declare inserted_count integer;
begin
  with clock as (
    select target.*, (now() at time zone h.timezone)::date local_date,
      (now() at time zone h.timezone)::time local_time
    from public.task_notification_targets target join public.households h on h.id = target.household_id
    where target_household_id is null or target.household_id = target_household_id
  ), due as (
    select clock.*, case when recurrence = 'none' then due_date else local_date end occurrence_date
    from clock where due_time is not null and due_date is not null and due_date <= local_date
      and (due_time <= local_time or (recurrence = 'none' and due_date < local_date))
      and (recurrence in ('none','daily')
        or (recurrence = 'weekdays' and extract(isodow from local_date) between 1 and 5)
        or (recurrence = 'weekly' and extract(isodow from local_date) = extract(isodow from due_date)))
  ), inserted as (
    insert into public.push_notification_outbox (household_id, recipient_user_id, task_id, kind, occurrence_date, title, body, target_url, dedupe_key)
    select due.household_id, due.recipient_user_id, due.task_id,
      case when household_wide then 'household_task_due' else 'task_due' end, due.occurrence_date,
      'Task due', due.title, '/tasks?task=' || due.task_id,
      'leaf:' || due.task_id || ':due:' || due.occurrence_date || ':' || due.recipient_user_id
    from due where not exists (select 1 from public.task_completions c where c.task_id = due.task_id and c.occurrence_date = due.occurrence_date)
      and exists (select 1 from public.push_subscriptions s where s.household_id = due.household_id and s.user_id = due.recipient_user_id and s.enabled
        and ((due.household_wide and s.household_tasks) or (not due.household_wide and s.task_due)))
    on conflict (dedupe_key) do nothing returning 1
  ) select count(*) into inserted_count from inserted;
  return inserted_count;
end;
$$;

create function public.push_message_is_current(message_id bigint)
returns boolean language sql security definer set search_path = public as $$
  select exists (
    select 1 from public.push_notification_outbox message
    join public.task_notification_targets target on (target.task_id = message.task_id or (message.kind = 'task_assigned' and target.root_id = message.task_id))
      and target.household_id = message.household_id and target.recipient_user_id = message.recipient_user_id
    join public.households h on h.id = target.household_id
    where message.id = message_id
      and (message.kind = 'task_assigned' or (
        ((message.kind = 'household_task_due') = target.household_wide)
        and (target.recurrence = 'none' or message.occurrence_date = (now() at time zone h.timezone)::date)
        and target.due_date is not null and target.due_time is not null
        and target.due_date <= (now() at time zone h.timezone)::date
        and (target.due_time <= (now() at time zone h.timezone)::time
          or (target.recurrence = 'none' and target.due_date < (now() at time zone h.timezone)::date))
        and (target.recurrence <> 'none' or target.due_date = message.occurrence_date)
        and (target.recurrence in ('none', 'daily')
          or (target.recurrence = 'weekdays' and extract(isodow from message.occurrence_date) between 1 and 5)
          or (target.recurrence = 'weekly' and extract(isodow from message.occurrence_date) = extract(isodow from target.due_date)))
        and not exists (select 1 from public.task_completions c where c.task_id = target.task_id and c.occurrence_date = message.occurrence_date)
      ))
  );
$$;
revoke all on function public.push_message_is_current(bigint) from public;
grant execute on function public.push_message_is_current(bigint) to service_role;

-- An assignment removed and later re-added is a new occurrence of assignment.
create or replace function public.enqueue_task_assignment_notification()
returns trigger language plpgsql security definer set search_path = public as $$
declare assigned_profile public.profiles%rowtype; assigned_task public.tasks%rowtype; recipient_id uuid;
begin
  select * into assigned_profile from public.profiles where id = new.profile_id and household_id = new.household_id;
  select * into assigned_task from public.tasks where id = new.task_id and household_id = new.household_id;
  for recipient_id in select distinct m.user_id from public.household_members m
    where m.household_id = new.household_id and (assigned_profile.linked_user_id is null or m.user_id = assigned_profile.linked_user_id)
      and exists (select 1 from public.push_subscriptions s where s.user_id = m.user_id and s.household_id = m.household_id and s.enabled and s.task_assignments)
  loop
    insert into public.push_notification_outbox (household_id, recipient_user_id, task_id, kind, title, body, target_url, dedupe_key)
    values (new.household_id, recipient_id, new.task_id, 'task_assigned', 'New task assignment', assigned_task.title,
      '/tasks?task=' || new.task_id, 'task:' || new.task_id || ':assigned:' || recipient_id || ':' || new.created_at)
    on conflict (dedupe_key) do nothing;
  end loop;
  return new;
end;
$$;
