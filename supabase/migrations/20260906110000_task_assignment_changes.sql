create or replace function public.update_task_with_assignments(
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
