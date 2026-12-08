-- Lets the setup checklist on a shared wall tablet see whether any family
-- device has notifications turned on, without exposing subscription data.
create function public.household_push_device_count(target_household_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when public.is_household_member(target_household_id) then (
      select count(*)::integer
      from public.push_subscriptions
      where household_id = target_household_id and enabled
    )
    else 0
  end;
$$;

revoke all on function public.household_push_device_count(uuid) from public, anon;
grant execute on function public.household_push_device_count(uuid) to authenticated;
