-- Tasks and checklists intentionally become one hierarchy. Existing responsibility
-- data is discarded: this migration establishes the model before public release.

drop trigger if exists enqueue_task_assignment_push on public.task_profile_assignments;
drop function if exists public.enqueue_task_assignment_notification();
drop function if exists public.enqueue_due_task_notifications(uuid);
drop function if exists public.create_task_with_assignments(uuid, text, text, date, time, text, uuid[]);
drop function if exists public.update_task_with_assignments(uuid, uuid, text, text, date, time, text, uuid[]);

alter publication supabase_realtime drop table
  public.tasks,
  public.task_profile_assignments,
  public.task_completions,
  public.checklists,
  public.checklist_items,
  public.checklist_item_profile_assignments,
  public.checklist_item_completions;

delete from public.push_notification_outbox;

drop table public.checklist_item_completions;
drop table public.checklist_item_profile_assignments;
drop table public.checklist_items;
drop table public.checklists;
drop table public.task_completions;
drop table public.task_profile_assignments;
drop table public.tasks cascade;

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  parent_task_id uuid,
  title text not null check (char_length(trim(title)) between 1 and 160),
  notes text check (notes is null or char_length(notes) <= 2000),
  due_date date,
  due_time time,
  recurrence text not null default 'none'
    check (recurrence in ('none', 'daily', 'weekdays', 'weekly')),
  assignment_mode text not null default 'household'
    check (assignment_mode in ('inherit', 'household', 'explicit')),
  position integer not null default 0 check (position >= 0),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, household_id),
  foreign key (parent_task_id, household_id)
    references public.tasks(id, household_id) on delete cascade,
  check (
    (parent_task_id is null and assignment_mode in ('household', 'explicit'))
    or parent_task_id is not null
  ),
  check (
    parent_task_id is null
    or (due_date is null and due_time is null and recurrence = 'none' and notes is null)
  )
);

create table public.task_profile_assignments (
  household_id uuid not null references public.households(id) on delete cascade,
  task_id uuid not null,
  profile_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (task_id, profile_id),
  foreign key (task_id, household_id)
    references public.tasks(id, household_id) on delete cascade,
  foreign key (profile_id, household_id)
    references public.profiles(id, household_id) on delete cascade
);

create table public.task_completions (
  household_id uuid not null references public.households(id) on delete cascade,
  task_id uuid not null,
  occurrence_date date not null,
  completed_by uuid not null references auth.users(id) on delete restrict,
  completed_at timestamptz not null default now(),
  primary key (task_id, occurrence_date),
  foreign key (task_id, household_id)
    references public.tasks(id, household_id) on delete cascade
);

alter table public.push_notification_outbox
  add constraint push_notification_outbox_task_id_household_id_fkey
  foreign key (task_id, household_id)
  references public.tasks(id, household_id) on delete cascade;

create index tasks_household_parent_position
  on public.tasks (household_id, parent_task_id, position, created_at);
create index task_assignments_household_task
  on public.task_profile_assignments (household_id, task_id);
create index task_completions_household_occurrence
  on public.task_completions (household_id, occurrence_date);

create function public.validate_task_hierarchy()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  parent_parent_id uuid;
begin
  if new.parent_task_id is null then
    if new.assignment_mode = 'inherit' then
      raise exception 'A root task cannot inherit an assignment' using errcode = '23514';
    end if;
    return new;
  end if;

  select parent_task_id into parent_parent_id
  from public.tasks
  where id = new.parent_task_id
    and household_id = new.household_id;

  if not found then
    raise exception 'Parent task not found in this household' using errcode = '23503';
  end if;
  if parent_parent_id is not null then
    raise exception 'Subtasks cannot contain subtasks' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.tasks as child
    where child.parent_task_id = new.id
      and child.household_id = new.household_id
  ) then
    raise exception 'A task with subtasks cannot become a subtask' using errcode = '23514';
  end if;

  return new;
end;
$$;

create trigger validate_task_hierarchy
before insert or update on public.tasks
for each row execute function public.validate_task_hierarchy();

create function public.validate_task_completion()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if exists (
    select 1 from public.tasks as child
    where child.parent_task_id = new.task_id
      and child.household_id = new.household_id
  ) then
    raise exception 'Parent completion is derived from its subtasks' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger validate_task_completion
before insert or update on public.task_completions
for each row execute function public.validate_task_completion();

alter table public.tasks enable row level security;
alter table public.task_profile_assignments enable row level security;
alter table public.task_completions enable row level security;

grant select, delete on public.tasks to authenticated;
grant insert (
  household_id, parent_task_id, title, notes, due_date, due_time,
  recurrence, assignment_mode, position, created_by
) on public.tasks to authenticated;
grant update (
  title, notes, due_date, due_time, recurrence, assignment_mode, position, updated_at
) on public.tasks to authenticated;
grant select, insert, delete on public.task_profile_assignments to authenticated;
grant select, insert, delete on public.task_completions to authenticated;

create policy "members can read tasks"
  on public.tasks for select to authenticated
  using (public.is_household_member(household_id));
create policy "adults can create tasks"
  on public.tasks for insert to authenticated
  with check (public.is_household_adult(household_id) and created_by = (select auth.uid()));
create policy "adults can update tasks"
  on public.tasks for update to authenticated
  using (public.is_household_adult(household_id))
  with check (public.is_household_adult(household_id));
create policy "adults can delete tasks"
  on public.tasks for delete to authenticated
  using (public.is_household_adult(household_id));

create policy "members can read task assignments"
  on public.task_profile_assignments for select to authenticated
  using (public.is_household_member(household_id));
create policy "adults can create task assignments"
  on public.task_profile_assignments for insert to authenticated
  with check (public.is_household_adult(household_id));
create policy "adults can delete task assignments"
  on public.task_profile_assignments for delete to authenticated
  using (public.is_household_adult(household_id));

create policy "members can read task completions"
  on public.task_completions for select to authenticated
  using (public.is_household_member(household_id));
create policy "members can complete tasks"
  on public.task_completions for insert to authenticated
  with check (
    public.is_household_member(household_id)
    and completed_by = (select auth.uid())
  );
create policy "members can reopen tasks"
  on public.task_completions for delete to authenticated
  using (public.is_household_member(household_id));

alter table public.tasks replica identity full;
alter table public.task_profile_assignments replica identity full;
alter table public.task_completions replica identity full;

alter publication supabase_realtime add table public.tasks;
alter publication supabase_realtime add table public.task_profile_assignments;
alter publication supabase_realtime add table public.task_completions;

create function public.create_task_with_assignments(
  target_household_id uuid,
  task_title text,
  task_notes text,
  task_due_date date,
  task_due_time time,
  task_recurrence text,
  assigned_profile_ids uuid[] default '{}',
  task_subtasks jsonb default '[]'::jsonb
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
    assignment_mode, created_by
  ) values (
    target_household_id, trim(task_title), nullif(trim(task_notes), ''),
    task_due_date, task_due_time, task_recurrence,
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
  task_subtasks jsonb default '[]'::jsonb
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
  where household_id = target_household_id and task_id = target_task_id;
  insert into public.task_profile_assignments (household_id, task_id, profile_id)
  select target_household_id, target_task_id, profile_id
  from unnest(coalesce(assigned_profile_ids, '{}'::uuid[])) as requested(profile_id);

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
    where household_id = target_household_id and task_id = subtask_id;
    if subtask_mode = 'explicit' then
      insert into public.task_profile_assignments (household_id, task_id, profile_id)
      select target_household_id, subtask_id, profile_id
      from unnest(subtask_profile_ids) as requested(profile_id);
    end if;
    subtask_position := subtask_position + 1;
  end loop;
end;
$$;

revoke all on function public.create_task_with_assignments(
  uuid, text, text, date, time, text, uuid[], jsonb
) from public;
revoke all on function public.update_task_with_assignments(
  uuid, uuid, text, text, date, time, text, uuid[], jsonb
) from public;
grant execute on function public.create_task_with_assignments(
  uuid, text, text, date, time, text, uuid[], jsonb
) to authenticated;
grant execute on function public.update_task_with_assignments(
  uuid, uuid, text, text, date, time, text, uuid[], jsonb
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
  select * into assigned_profile from public.profiles
  where id = new.profile_id and household_id = new.household_id;
  select * into assigned_task from public.tasks
  where id = new.task_id and household_id = new.household_id;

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
        select 1 from public.push_subscriptions as subscription
        where subscription.household_id = new.household_id
          and subscription.user_id = candidate.user_id
          and subscription.enabled
          and subscription.task_assignments
      )
  loop
    insert into public.push_notification_outbox (
      household_id, recipient_user_id, task_id, kind, title, body,
      target_url, dedupe_key
    ) values (
      new.household_id, recipient_id, new.task_id, 'task_assigned',
      'New task assignment', assigned_task.title,
      '/tasks?task=' || new.task_id::text,
      'task:' || new.task_id::text || ':assigned:' || recipient_id::text
    ) on conflict (dedupe_key) do nothing;
  end loop;
  return new;
end;
$$;

create trigger enqueue_task_assignment_push
after insert on public.task_profile_assignments
for each row execute function public.enqueue_task_assignment_notification();

revoke all on function public.validate_task_hierarchy() from public;
revoke all on function public.validate_task_completion() from public;
revoke all on function public.enqueue_task_assignment_notification() from public;

create function public.enqueue_due_task_notifications(target_household_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  inserted_count integer;
begin
  with task_clock as (
    select task.*,
      (clock_timestamp() at time zone household.timezone)::date as local_date,
      (clock_timestamp() at time zone household.timezone)::time as local_time
    from public.tasks as task
    join public.households as household on household.id = task.household_id
    where task.parent_task_id is null
      and (target_household_id is null or task.household_id = target_household_id)
  ),
  due_task as (
    select task_clock.*,
      case when recurrence = 'none' then due_date else local_date end as occurrence_date
    from task_clock
    where due_time is not null
      and (
        (recurrence = 'none' and due_date is not null and due_date <= local_date
          and (due_date < local_date or due_time <= local_time))
        or (recurrence = 'daily' and coalesce(due_date, local_date) <= local_date
          and due_time <= local_time)
        or (recurrence = 'weekdays' and coalesce(due_date, local_date) <= local_date
          and extract(isodow from local_date) between 1 and 5 and due_time <= local_time)
        or (recurrence = 'weekly' and due_date is not null and due_date <= local_date
          and extract(isodow from due_date) = extract(isodow from local_date)
          and due_time <= local_time)
      )
  ),
  incomplete_task as (
    select due_task.* from due_task
    where (
      (
        not exists (select 1 from public.tasks as child where child.parent_task_id = due_task.id)
        and not exists (
          select 1 from public.task_completions as completion
          where completion.task_id = due_task.id
            and completion.occurrence_date = due_task.occurrence_date
        )
      )
      or (
        exists (select 1 from public.tasks as child where child.parent_task_id = due_task.id)
        and exists (
          select 1 from public.tasks as child
          where child.parent_task_id = due_task.id
            and not exists (
              select 1 from public.task_completions as completion
              where completion.task_id = child.id
                and completion.occurrence_date = due_task.occurrence_date
            )
        )
      )
    )
  ),
  assigned_recipient as (
    select distinct task.household_id, task.id as task_id, task.title as task_title,
      task.occurrence_date,
      coalesce(profile.linked_user_id, household_user.user_id) as recipient_user_id,
      false as household_wide
    from incomplete_task as task
    join public.task_profile_assignments as assignment
      on assignment.task_id = task.id and assignment.household_id = task.household_id
    join public.profiles as profile
      on profile.id = assignment.profile_id and profile.household_id = assignment.household_id
    left join public.household_members as household_user
      on profile.linked_user_id is null and household_user.household_id = task.household_id
  ),
  household_recipient as (
    select task.household_id, task.id as task_id, task.title as task_title,
      task.occurrence_date, household_user.user_id as recipient_user_id,
      true as household_wide
    from incomplete_task as task
    join public.household_members as household_user
      on household_user.household_id = task.household_id
    where not exists (
      select 1 from public.task_profile_assignments as assignment
      where assignment.task_id = task.id and assignment.household_id = task.household_id
    )
  ),
  recipient as (
    select * from assigned_recipient where recipient_user_id is not null
    union
    select * from household_recipient
  ),
  inserted as (
    insert into public.push_notification_outbox (
      household_id, recipient_user_id, task_id, kind, occurrence_date,
      title, body, target_url, dedupe_key
    )
    select recipient.household_id, recipient.recipient_user_id, recipient.task_id,
      case when recipient.household_wide then 'household_task_due' else 'task_due' end,
      recipient.occurrence_date,
      case when recipient.household_wide then 'Household task due' else 'Task due' end,
      recipient.task_title,
      '/tasks?task=' || recipient.task_id::text,
      'task:' || recipient.task_id::text || ':due:' || recipient.occurrence_date::text
        || ':' || recipient.recipient_user_id::text
    from recipient
    where exists (
      select 1 from public.push_subscriptions as subscription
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

revoke all on function public.enqueue_due_task_notifications(uuid) from public;
grant execute on function public.enqueue_due_task_notifications(uuid) to service_role;

comment on table public.tasks is
  'Unified task definitions. A root with children is rendered as a checklist or routine; recurrence is inherited by its children.';
comment on table public.task_completions is
  'One row per actionable task occurrence. Parent completion is derived from child rows.';
