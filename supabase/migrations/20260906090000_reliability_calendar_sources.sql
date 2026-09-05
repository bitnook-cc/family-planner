alter table public.households add column week_start integer not null default 1 check (week_start in (0, 1));
grant update (week_start) on public.households to authenticated;
alter table public.event_colour_overrides add column checked_at timestamptz;

create table public.household_calendar_sources (
  household_id uuid not null references public.households(id) on delete cascade,
  calendar_id text not null,
  connection_id uuid not null references public.google_calendar_connections(id) on delete cascade,
  summary text not null,
  access_role text not null check (access_role in ('reader', 'writer', 'owner')),
  profile_ids uuid[] not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (household_id, calendar_id)
);
alter table public.household_calendar_sources enable row level security;
revoke all on public.household_calendar_sources from anon, authenticated;
grant all on public.household_calendar_sources to service_role;
insert into public.household_calendar_sources (household_id, calendar_id, connection_id, summary, access_role)
select household_id, default_calendar_id, connection_id, 'Household calendar', 'writer'
from public.household_calendar_settings;

create function public.set_household_default_calendar(
  target_household uuid, target_connection uuid, target_user uuid,
  target_calendar text, calendar_summary text, calendar_role text
) returns void language plpgsql security definer set search_path = public as $$
begin
  if calendar_role not in ('writer', 'owner') or not exists (
    select 1 from public.google_calendar_connections c
    join public.household_members m on m.user_id = c.user_id
    where c.id = target_connection and c.user_id = target_user
      and m.household_id = target_household and m.role in ('owner', 'adult')
  ) then raise exception 'Writable household calendar required'; end if;
  insert into public.household_calendar_sources (household_id, calendar_id, connection_id, summary, access_role)
    values (target_household, target_calendar, target_connection, calendar_summary, calendar_role)
    on conflict (household_id, calendar_id) do update set
      connection_id = excluded.connection_id, summary = excluded.summary,
      access_role = excluded.access_role, updated_at = now();
  insert into public.household_calendar_settings (household_id, connection_id, default_calendar_id, configured_by)
    values (target_household, target_connection, target_calendar, target_user)
    on conflict (household_id) do update set connection_id = excluded.connection_id,
      default_calendar_id = excluded.default_calendar_id, configured_by = excluded.configured_by, updated_at = now();
end;
$$;
revoke all on function public.set_household_default_calendar(uuid, uuid, uuid, text, text, text) from public;
grant execute on function public.set_household_default_calendar(uuid, uuid, uuid, text, text, text) to service_role;

alter table public.google_photos_oauth_attempts
  add column checkpoint_ciphertext text,
  add column checkpoint_iv text,
  add column device_checkpoint jsonb,
  add column lease_until timestamptz,
  add column lease_id uuid;

create function public.claim_photo_attempt(target_id uuid, target_household uuid, target_user uuid, claim_id uuid)
returns setof public.google_photos_oauth_attempts language sql security definer set search_path = public as $$
  update public.google_photos_oauth_attempts
  set lease_until = now() + interval '2 minutes', lease_id = claim_id
  where id = target_id and household_id = target_household and user_id = target_user
    and (lease_until is null or lease_until < now())
  returning *;
$$;
revoke all on function public.claim_photo_attempt(uuid, uuid, uuid, uuid) from public;
grant execute on function public.claim_photo_attempt(uuid, uuid, uuid, uuid) to service_role;

create table public.mutation_receipts (
  household_id uuid not null references public.households(id) on delete cascade,
  operation_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  result_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (household_id, operation_id)
);
alter table public.mutation_receipts enable row level security;
grant select, insert on public.mutation_receipts to authenticated;
create policy "own household mutation receipts" on public.mutation_receipts for select to authenticated
  using (user_id = auth.uid() and public.is_household_member(household_id));
create policy "record own household mutations" on public.mutation_receipts for insert to authenticated
  with check (user_id = auth.uid() and public.is_household_adult(household_id));

create function public.create_task_command(
  target_household_id uuid, operation_id uuid, task_title text, task_notes text,
  task_due_date date, task_due_time time, task_recurrence text, assigned_profile_ids uuid[], task_subtasks jsonb
) returns uuid language plpgsql security invoker set search_path = public as $$
declare result uuid;
begin
  if not public.is_household_adult(target_household_id) then raise exception 'Household access required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(target_household_id::text || operation_id::text, 0));
  select result_id into result from public.mutation_receipts r
    where r.household_id = target_household_id and r.operation_id = create_task_command.operation_id;
  if result is not null then return result; end if;
  result := public.create_task_with_assignments(target_household_id, task_title, task_notes,
    task_due_date, task_due_time, task_recurrence, assigned_profile_ids, task_subtasks);
  insert into public.mutation_receipts values (target_household_id, operation_id, auth.uid(), result, now());
  return result;
end;
$$;
revoke all on function public.create_task_command(uuid, uuid, text, text, date, time, text, uuid[], jsonb) from public;
grant execute on function public.create_task_command(uuid, uuid, text, text, date, time, text, uuid[], jsonb) to authenticated;

create function public.save_reminder_command(
  target_household_id uuid, target_id uuid, operation_id uuid,
  reminder_title text, reminder_notes text, reminder_date date, reminder_time time,
  reminder_recurrence text, assigned_profile_ids uuid[]
) returns uuid language plpgsql security invoker set search_path = public as $$
declare result uuid;
begin
  if not public.is_household_adult(target_household_id) then raise exception 'Household access required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(target_household_id::text || operation_id::text, 0));
  if target_id is null then
    select result_id into result from public.mutation_receipts r
      where r.household_id = target_household_id and r.operation_id = save_reminder_command.operation_id;
    if result is not null then return result; end if;
    insert into public.reminders (household_id, title, notes, starts_on, reminder_time, recurrence, created_by)
      values (target_household_id, reminder_title, reminder_notes, reminder_date, reminder_time, reminder_recurrence, auth.uid())
      returning id into result;
    insert into public.mutation_receipts values (target_household_id, operation_id, auth.uid(), result, now());
  else
    update public.reminders set title = reminder_title, notes = reminder_notes, starts_on = reminder_date,
      reminder_time = save_reminder_command.reminder_time, recurrence = reminder_recurrence, updated_at = now()
      where household_id = target_household_id and id = target_id returning id into result;
    if result is null then raise exception 'Reminder not found'; end if;
  end if;
  delete from public.reminder_profile_assignments where household_id = target_household_id and reminder_id = result;
  insert into public.reminder_profile_assignments (household_id, reminder_id, profile_id)
    select target_household_id, result, profile_id from unnest(assigned_profile_ids) as p(profile_id);
  return result;
end;
$$;
revoke all on function public.save_reminder_command(uuid, uuid, uuid, text, text, date, time, text, uuid[]) from public;
grant execute on function public.save_reminder_command(uuid, uuid, uuid, text, text, date, time, text, uuid[]) to authenticated;

create table public.push_delivery_receipts (
  outbox_id bigint not null references public.push_notification_outbox(id) on delete cascade,
  subscription_id uuid not null references public.push_subscriptions(id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (outbox_id, subscription_id)
);
alter table public.push_delivery_receipts enable row level security;
revoke all on public.push_delivery_receipts from anon, authenticated;
grant all on public.push_delivery_receipts to service_role;
