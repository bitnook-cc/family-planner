/**
 * Add one recipe from the catalogue to a household's collection, without
 * subscribing to a set. A recipe the household already has (copied before, or
 * under the same title) is linked and returned instead of copied again.
 * Adding a recipe the household deleted brings it back. Returns its id.
 */
create function public.add_catalogue_recipe(p_household uuid, p_slug text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.recipe_catalogue;
  found_id uuid;
begin
  if (select auth.uid()) is null or not public.is_household_member(p_household) then
    raise exception 'Not a member of this household' using errcode = '42501';
  end if;
  select * into c from public.recipe_catalogue where slug = p_slug;
  if not found then
    raise exception 'No such catalogue recipe' using errcode = 'P0002';
  end if;

  delete from public.recipe_catalogue_removals where household_id = p_household and recipe_slug = p_slug;

  select id into found_id from public.recipes where household_id = p_household and catalogue_slug = p_slug;
  if found_id is not null then
    return found_id;
  end if;

  select id into found_id from public.recipes
  where household_id = p_household and lower(trim(title)) = lower(trim(c.title))
  order by catalogue_slug is not null, updated_at desc
  limit 1;
  if found_id is not null then
    update public.recipes set catalogue_slug = p_slug where id = found_id and catalogue_slug is null;
    return found_id;
  end if;

  insert into public.recipes (
    household_id, title, summary, servings, prep_minutes, cook_minutes, fridge_days, freezer_friendly,
    ingredients, method, tags, source_url, photo_url, created_by, catalogue_slug
  )
  values (
    p_household, c.title, c.summary, c.servings, c.prep_minutes, c.cook_minutes, c.fridge_days, c.freezer_friendly,
    c.ingredients, c.method, c.tags, c.source_url, c.photo_url, (select auth.uid()), c.slug
  )
  returning id into found_id;
  return found_id;
end;
$$;

revoke all on function public.add_catalogue_recipe(uuid, text) from public, anon;
grant execute on function public.add_catalogue_recipe(uuid, text) to authenticated;
