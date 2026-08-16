create unique index profiles_identity_household
  on public.profiles (id, household_id);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 160),
  notes text check (notes is null or char_length(notes) <= 2000),
  due_date date,
  due_time time,
  recurrence text not null default 'none' check (recurrence in ('none', 'daily', 'weekdays', 'weekly')),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, household_id)
);

create table public.task_profile_assignments (
  household_id uuid not null references public.households(id) on delete cascade,
  task_id uuid not null,
  profile_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (task_id, profile_id),
  foreign key (task_id, household_id) references public.tasks(id, household_id) on delete cascade,
  foreign key (profile_id, household_id) references public.profiles(id, household_id) on delete cascade
);

create table public.task_completions (
  household_id uuid not null references public.households(id) on delete cascade,
  task_id uuid not null,
  occurrence_date date not null,
  completed_by uuid not null references auth.users(id) on delete restrict,
  completed_at timestamptz not null default now(),
  primary key (task_id, occurrence_date),
  foreign key (task_id, household_id) references public.tasks(id, household_id) on delete cascade
);

create table public.checklists (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 120),
  recurrence text not null default 'daily' check (recurrence in ('none', 'daily', 'weekdays', 'weekly')),
  starts_on date not null default current_date,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, household_id)
);

create table public.checklist_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  checklist_id uuid not null,
  title text not null check (char_length(trim(title)) between 1 and 160),
  position integer not null default 0 check (position >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, household_id),
  foreign key (checklist_id, household_id) references public.checklists(id, household_id) on delete cascade
);

create table public.checklist_item_profile_assignments (
  household_id uuid not null references public.households(id) on delete cascade,
  checklist_item_id uuid not null,
  profile_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (checklist_item_id, profile_id),
  foreign key (checklist_item_id, household_id)
    references public.checklist_items(id, household_id) on delete cascade,
  foreign key (profile_id, household_id)
    references public.profiles(id, household_id) on delete cascade
);

create table public.checklist_item_completions (
  household_id uuid not null references public.households(id) on delete cascade,
  checklist_item_id uuid not null,
  occurrence_date date not null,
  completed_by uuid not null references auth.users(id) on delete restrict,
  completed_at timestamptz not null default now(),
  primary key (checklist_item_id, occurrence_date),
  foreign key (checklist_item_id, household_id)
    references public.checklist_items(id, household_id) on delete cascade
);

create index tasks_household_created_at
  on public.tasks (household_id, created_at);
create index task_assignments_household_task
  on public.task_profile_assignments (household_id, task_id);
create index task_completions_household_occurrence
  on public.task_completions (household_id, occurrence_date);
create index checklists_household_created_at
  on public.checklists (household_id, created_at);
create index checklist_items_household_checklist_position
  on public.checklist_items (household_id, checklist_id, position);
create index checklist_item_assignments_household_item
  on public.checklist_item_profile_assignments (household_id, checklist_item_id);
create index checklist_item_completions_household_occurrence
  on public.checklist_item_completions (household_id, occurrence_date);

alter table public.tasks enable row level security;
alter table public.task_profile_assignments enable row level security;
alter table public.task_completions enable row level security;
alter table public.checklists enable row level security;
alter table public.checklist_items enable row level security;
alter table public.checklist_item_profile_assignments enable row level security;
alter table public.checklist_item_completions enable row level security;

grant select, delete on public.tasks, public.checklists, public.checklist_items to authenticated;
grant insert (household_id, title, notes, due_date, due_time, recurrence, created_by)
  on public.tasks to authenticated;
grant update (title, notes, due_date, due_time, recurrence, updated_at)
  on public.tasks to authenticated;
grant insert (household_id, title, recurrence, starts_on, created_by)
  on public.checklists to authenticated;
grant update (title, recurrence, starts_on, updated_at)
  on public.checklists to authenticated;
grant insert (household_id, checklist_id, title, position)
  on public.checklist_items to authenticated;
grant update (title, position, updated_at)
  on public.checklist_items to authenticated;

grant select, insert, delete on public.task_profile_assignments,
  public.checklist_item_profile_assignments to authenticated;
grant select, insert, delete on public.task_completions,
  public.checklist_item_completions to authenticated;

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

create policy "members can read checklists"
  on public.checklists for select to authenticated
  using (public.is_household_member(household_id));
create policy "adults can create checklists"
  on public.checklists for insert to authenticated
  with check (public.is_household_adult(household_id) and created_by = (select auth.uid()));
create policy "adults can update checklists"
  on public.checklists for update to authenticated
  using (public.is_household_adult(household_id))
  with check (public.is_household_adult(household_id));
create policy "adults can delete checklists"
  on public.checklists for delete to authenticated
  using (public.is_household_adult(household_id));

create policy "members can read checklist items"
  on public.checklist_items for select to authenticated
  using (public.is_household_member(household_id));
create policy "adults can create checklist items"
  on public.checklist_items for insert to authenticated
  with check (public.is_household_adult(household_id));
create policy "adults can update checklist items"
  on public.checklist_items for update to authenticated
  using (public.is_household_adult(household_id))
  with check (public.is_household_adult(household_id));
create policy "adults can delete checklist items"
  on public.checklist_items for delete to authenticated
  using (public.is_household_adult(household_id));

create policy "members can read checklist assignments"
  on public.checklist_item_profile_assignments for select to authenticated
  using (public.is_household_member(household_id));
create policy "adults can create checklist assignments"
  on public.checklist_item_profile_assignments for insert to authenticated
  with check (public.is_household_adult(household_id));
create policy "adults can delete checklist assignments"
  on public.checklist_item_profile_assignments for delete to authenticated
  using (public.is_household_adult(household_id));

create policy "members can read checklist completions"
  on public.checklist_item_completions for select to authenticated
  using (public.is_household_member(household_id));
create policy "members can complete checklist items"
  on public.checklist_item_completions for insert to authenticated
  with check (
    public.is_household_member(household_id)
    and completed_by = (select auth.uid())
  );
create policy "members can reopen checklist items"
  on public.checklist_item_completions for delete to authenticated
  using (public.is_household_member(household_id));

alter table public.tasks replica identity full;
alter table public.task_profile_assignments replica identity full;
alter table public.task_completions replica identity full;
alter table public.checklists replica identity full;
alter table public.checklist_items replica identity full;
alter table public.checklist_item_profile_assignments replica identity full;
alter table public.checklist_item_completions replica identity full;

alter publication supabase_realtime add table public.tasks;
alter publication supabase_realtime add table public.task_profile_assignments;
alter publication supabase_realtime add table public.task_completions;
alter publication supabase_realtime add table public.checklists;
alter publication supabase_realtime add table public.checklist_items;
alter publication supabase_realtime add table public.checklist_item_profile_assignments;
alter publication supabase_realtime add table public.checklist_item_completions;

comment on table public.task_completions is
  'One row per completed task occurrence; recurring tasks receive a fresh occurrence each scheduled day.';
comment on table public.checklist_item_completions is
  'One row per completed checklist-item occurrence so recurring checklists start clean.';
