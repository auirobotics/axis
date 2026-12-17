begin;

create domain public.axis_https as text check (
  length(value) <= 2048
  and value ~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*(:[0-9]{1,5})?([/?#]|$)'
  and value !~ '[[:space:]\\]'
  and lower(value) !~ '([?&#])(token|access_token|sig|signature|key|password|code|x-amz-[^=]+)='
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 140),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 90),
  status text not null check (status in ('Active', 'Completed', 'Upcoming', 'Paused')),
  lead uuid not null references public.people,
  description text not null check (length(description) <= 12000),
  cover uuid,
  archived_at timestamptz
);
create index projects_lead on public.projects (lead);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  project uuid not null references public.projects,
  person uuid not null references public.people,
  start date not null default (now() at time zone 'Africa/Casablanca')::date,
  "end" date,
  check ("end" is null or "end" >= start)
);
create unique index memberships_live on public.memberships (project, person) where "end" is null;
create index memberships_person on public.memberships (person);

create table public.milestones (
  id uuid primary key default gen_random_uuid(),
  project uuid not null references public.projects,
  title text not null check (length(btrim(title)) between 1 and 180),
  due date not null check (due between '2000-01-01' and '2200-12-31'),
  completed timestamptz,
  position bigint not null default 0
);

create table public.project_links (
  id uuid primary key default gen_random_uuid(),
  project uuid not null references public.projects,
  kind text not null check (kind in ('GitHub', 'CAD', 'OneDrive', 'Drive', 'other')),
  title text not null check (length(btrim(title)) between 1 and 140),
  href public.axis_https not null
);

create table public.boards (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('project','event','club')),
  project uuid unique references public.projects,
  event uuid unique,
  check ((kind = 'project') = (project is not null)),
  check ((kind = 'event') = (event is not null))
);
create unique index boards_club on public.boards (kind) where kind = 'club';

create table public.board_columns (
  id uuid primary key default gen_random_uuid(),
  board uuid not null references public.boards,
  name text not null check (length(btrim(name)) between 1 and 70),
  position bigint not null,
  limit_count integer check (limit_count > 0),
  semantic text not null check (semantic in ('backlog','todo','doing','review','done','other')),
  unique (id, board)
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  board uuid not null references public.boards,
  lane uuid not null,
  position bigint not null,
  title text not null check (length(btrim(title)) between 1 and 200),
  body text not null default '' check (length(body) <= 24000),
  due date check (due between '2000-01-01' and '2200-12-31'),
  priority text not null default 'Medium' check (priority in ('Low','Medium','High','Urgent')),
  blocked boolean not null default false,
  reason text check (length(reason) <= 1000),
  github public.axis_https check (github ~ '^https://github[.]com/[^/]+/[^/]+/(issues|pull)/[1-9][0-9]*(/|$)'),
  creator uuid not null references public.people,
  completed timestamptz,
  foreign key (lane, board) references public.board_columns (id, board),
  check ((blocked and length(btrim(coalesce(reason, ''))) > 0) or (not blocked and reason is null))
);

create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  task uuid not null references public.tasks,
  person uuid not null references public.people,
  assigned_by uuid not null references public.people
);

create table public.labels (
  id uuid primary key default gen_random_uuid(),
  board uuid not null references public.boards,
  name text not null check (length(btrim(name)) between 1 and 60)
);

create table public.task_labels (
  id uuid primary key default gen_random_uuid(),
  task uuid not null references public.tasks,
  label uuid not null references public.labels
);

create table public.checks (
  id uuid primary key default gen_random_uuid(),
  task uuid not null references public.tasks,
  body text not null check (length(btrim(body)) between 1 and 300),
  position bigint not null default 0,
  checked boolean not null default false,
  checked_by uuid references public.people,
  check (checked = (checked_by is not null))
);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  task uuid not null references public.tasks,
  author uuid not null references public.people,
  body text not null check (length(btrim(body)) between 1 and 8000)
);

create table public.mentions (
  id uuid primary key default gen_random_uuid(),
  comment uuid not null references public.comments,
  person uuid not null references public.people
);

create table public.task_links (
  id uuid primary key default gen_random_uuid(),
  task uuid not null references public.tasks,
  author uuid not null references public.people,
  title text not null check (length(btrim(title)) between 1 and 140),
  href public.axis_https not null
);

create table public.time_entries (
  id uuid primary key default gen_random_uuid(),
  task uuid not null references public.tasks,
  person uuid not null references public.people,
  worked date not null check (worked between '2000-01-01' and '2200-12-31'),
  minutes integer not null check (minutes between 1 and 1440)
);

create table public.credits (
  id uuid primary key default gen_random_uuid(),
  task uuid not null references public.tasks,
  person uuid not null references public.people,
  completed timestamptz not null,
  undone timestamptz
);

do $$
declare target text;
begin
  foreach target in array array['projects','milestones','project_links','boards','board_columns','tasks',
    'assignments','labels','task_labels','checks','comments','mentions','task_links','time_entries']
  loop
    perform axis_private.prepare_table(('public.' || target)::regclass, true);
  end loop;
  perform axis_private.prepare_table('public.memberships');
  perform axis_private.prepare_table('public.credits');
end;
$$;

create unique index board_one_done on public.board_columns (board) where semantic = 'done' and deleted_at is null;
create index board_live_columns on public.board_columns (board, position) where deleted_at is null;
create index tasks_lane_position on public.tasks (lane, position, id) where deleted_at is null;
create index tasks_live_board on public.tasks (board) where deleted_at is null;
create unique index assignments_live on public.assignments (task, person) where deleted_at is null;
create index assignments_person on public.assignments (person, task) where deleted_at is null;
create unique index labels_live on public.labels (board, lower(name)) where deleted_at is null;
create unique index task_labels_live on public.task_labels (task, label) where deleted_at is null;
create unique index mentions_live on public.mentions (comment, person) where deleted_at is null;
create unique index active_credit on public.credits (task, person) where undone is null;
create index credits_person on public.credits (person, completed);
create index checks_task on public.checks (task);
create index comments_task on public.comments (task);
create index task_links_task on public.task_links (task);
create index time_entries_person on public.time_entries (person, worked) where deleted_at is null;

create function axis_private.is_eligible_member(person_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.people p join public.roles r on r.person = p.id
    join public.identities i on i.person = p.id
    where p.id = person_id and p.kind = 'internal' and p.status = 'Active'
      and p.erased_at is null and p.deleted_at is null and i.enabled and i.revoked_at is null
      and r.role in ('Board','Member') and r.start <= now() and r."end" is null);
$$;

create function axis_private.project_scope(project_id uuid, requested text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select axis_private.is_internal()) and exists (
    select 1 from public.projects p where p.id = project_id and p.deleted_at is null
    and case requested
      when 'read' then true
      when 'lead' then p.lead = (select axis_private.actor()) and (select axis_private.is_member())
      when 'manage' then p.archived_at is null
        and ((select axis_private.is_board()) or
          (p.lead = (select axis_private.actor()) and (select axis_private.is_member())))
      when 'work' then p.archived_at is null
        and ((select axis_private.is_board()) or ((select axis_private.is_member()) and exists (
          select 1 from public.memberships m where m.project = p.id
          and m.person = (select axis_private.actor()) and m."end" is null)))
      else false end
  );
$$;

create function axis_private.board_scope(board_id uuid, requested text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.boards b where b.id = board_id and b.deleted_at is null
      and case when b.kind = 'project' then axis_private.project_scope(b.project, requested)
        else (select axis_private.is_board()) end
  );
$$;

create function axis_private.task_scope(task_id uuid, requested text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.tasks t where t.id = task_id and t.deleted_at is null
    and axis_private.board_scope(t.board, requested));
$$;

create function axis_private.comment_visible(comment_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.comments c where c.id = comment_id
    and c.deleted_at is null and axis_private.task_scope(c.task, 'read'));
$$;

grant execute on function axis_private.project_scope(uuid,text), axis_private.board_scope(uuid,text),
  axis_private.task_scope(uuid,text), axis_private.comment_visible(uuid) to authenticated;

grant select on public.projects, public.memberships, public.milestones, public.project_links,
  public.boards, public.board_columns, public.tasks, public.assignments, public.labels,
  public.task_labels, public.checks, public.comments, public.mentions, public.task_links,
  public.time_entries, public.credits to authenticated;
grant update (name, slug, status, description) on public.projects to authenticated;
grant insert (project, title, due, completed, position), update (title, due, completed, position)
  on public.milestones to authenticated;
grant insert (project, kind, title, href), update (kind, title, href)
  on public.project_links to authenticated;
grant insert (board, name), update (name) on public.labels to authenticated;
grant insert (task, body, position), update (body, position) on public.checks to authenticated;

create policy projects_read on public.projects for select to authenticated
  using (deleted_at is null and (select axis_private.is_internal()));
create policy projects_edit on public.projects for update to authenticated
  using (axis_private.project_scope(id, 'manage'))
  with check (deleted_at is null and axis_private.project_scope(id, 'manage'));
create policy memberships_read on public.memberships for select to authenticated using (
  axis_private.project_scope(project, 'read') and
    ("end" is null or (select axis_private.is_board()) or person = (select axis_private.actor())));

do $$
declare target text;
begin
  foreach target in array array['milestones','project_links']
  loop
    execute format('create policy %I on public.%I for select to authenticated
      using (deleted_at is null and axis_private.project_scope(project, ''read''))',
      target || '_read', target);
    execute format('create policy %I on public.%I for insert to authenticated
      with check (deleted_at is null and axis_private.project_scope(project, ''manage''))',
      target || '_add', target);
    execute format('create policy %I on public.%I for update to authenticated
      using (deleted_at is null and axis_private.project_scope(project, ''manage''))
      with check (deleted_at is null and axis_private.project_scope(project, ''manage''))',
      target || '_edit', target);
  end loop;
  foreach target in array array['board_columns','labels','tasks']
  loop
    execute format('create policy %I on public.%I for select to authenticated
      using (deleted_at is null and axis_private.board_scope(board, ''read''))',
      target || '_read', target);
  end loop;
  foreach target in array array['assignments','task_labels','checks','comments','task_links']
  loop
    execute format('create policy %I on public.%I for select to authenticated
      using (deleted_at is null and axis_private.task_scope(task, ''read''))',
      target || '_read', target);
  end loop;
  foreach target in array array['projects','memberships','milestones','project_links','boards',
    'board_columns','tasks','assignments','labels','task_labels','checks','comments','task_links','time_entries']
  loop
    execute format('create trigger axis_audit after insert or update or delete on public.%I
      for each row execute function axis_private.log_change()', target);
  end loop;
end;
$$;

create policy boards_read on public.boards for select to authenticated
  using (deleted_at is null and axis_private.board_scope(id, 'read'));
create policy labels_add on public.labels for insert to authenticated
  with check (deleted_at is null and axis_private.board_scope(board,'manage'));
create policy labels_edit on public.labels for update to authenticated
  using (deleted_at is null and axis_private.board_scope(board,'manage'))
  with check (deleted_at is null and axis_private.board_scope(board,'manage'));
create policy checks_add on public.checks for insert to authenticated
  with check (deleted_at is null and axis_private.task_scope(task,'work'));
create policy checks_edit on public.checks for update to authenticated
  using (deleted_at is null and axis_private.task_scope(task,'work'))
  with check (deleted_at is null and axis_private.task_scope(task,'work'));
create policy mentions_read on public.mentions for select to authenticated
  using (deleted_at is null and axis_private.comment_visible(comment));
create policy time_read on public.time_entries for select to authenticated
  using (deleted_at is null and ((select axis_private.is_board()) or
    axis_private.task_scope(task,'lead') or (person = (select axis_private.actor())
    and axis_private.task_scope(task,'read'))));
create policy credits_read on public.credits for select to authenticated using (
  (select axis_private.is_board()) or
    ((select axis_private.is_member()) and person = (select axis_private.actor())));

create function axis_private.setup_board() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into public.board_columns (board, name, position, semantic)
  values (new.id,'Backlog',1024,'backlog'), (new.id,'To do',2048,'todo'),
    (new.id,'In progress',3072,'doing'), (new.id,'Review',4096,'review'),
    (new.id,'Done',5120,'done');
  insert into public.labels (board, name)
  select new.id, name from unnest(array['Mechanical','Electronics','Software','Design','Admin','Outreach']) name;
  return new;
end;
$$;
create trigger create_board_columns after insert on public.boards
  for each row execute function axis_private.setup_board();

create function axis_private.setup_project() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not axis_private.is_eligible_member(new.lead) then
    raise exception 'Select an active member as lead' using errcode = '23514';
  end if;
  insert into public.memberships (project, person) values (new.id, new.lead);
  insert into public.boards (kind, project) values ('project', new.id);
  return new;
end;
$$;
create trigger create_project_board after insert on public.projects
  for each row execute function axis_private.setup_project();

insert into public.boards (kind) values ('club');

create function public.create_project(project_name text, project_slug text, project_status text,
  project_lead uuid, project_description text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare project_id uuid;
begin
  if not axis_private.is_board() then raise exception 'Access unavailable' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(751601);
  insert into public.projects (name, slug, status, lead, description)
    values (btrim(project_name), btrim(project_slug), project_status, project_lead, project_description)
    returning id into project_id;
  return project_id;
end;
$$;

create function public.set_project_member(project_id uuid, member_id uuid, active boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare current_lead uuid;
begin
  perform pg_advisory_xact_lock(751601);
  if not axis_private.project_scope(project_id, 'manage') then
    raise exception 'Access unavailable' using errcode = '42501';
  end if;
  select lead into current_lead from public.projects where id = project_id for update;
  if active then
    if not axis_private.is_eligible_member(member_id) then
      raise exception 'Select an active member' using errcode = '23514';
    end if;
    insert into public.memberships (project, person) values (project_id, member_id)
      on conflict (project, person) where "end" is null do nothing;
  else
    if member_id = current_lead then raise exception 'Transfer the lead first' using errcode = '23514'; end if;
    update public.memberships set "end" = (now() at time zone 'Africa/Casablanca')::date
      where project = project_id and person = member_id and "end" is null;
  end if;
end;
$$;

create function public.configure_project(project_id uuid, new_lead uuid, archive boolean, expected integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not axis_private.is_board() then raise exception 'Access unavailable' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(751601);
  perform 1 from public.boards where project = project_id for update;
  if not axis_private.is_eligible_member(new_lead) then
    raise exception 'Select an active member as lead' using errcode = '23514';
  end if;
  update public.projects p set lead = new_lead,
    archived_at = case when archive then coalesce(p.archived_at, now()) end
    where p.id = project_id and p.deleted_at is null and p.version = expected;
  if not found then raise exception 'Project changed. Refresh and retry.' using errcode = '40001'; end if;
  insert into public.memberships (project, person) values (project_id, new_lead)
    on conflict (project, person) where "end" is null do nothing;
end;
$$;

create function axis_private.require_board(board_id uuid, requested text) returns void
language plpgsql set search_path = '' as $$
begin
  if not axis_private.board_scope(board_id, requested) then
    raise exception 'Access unavailable' using errcode = '42501';
  end if;
  perform 1 from public.boards where id = board_id for update;
  if not axis_private.board_scope(board_id, requested) then
    raise exception 'Access unavailable' using errcode = '42501';
  end if;
end;
$$;

create function public.save_column(board_id uuid, column_id uuid, column_name text,
  new_position bigint, wip_limit integer, expected integer default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare saved_id uuid;
begin
  perform axis_private.require_board(board_id,'manage');
  if column_id is null then
    insert into public.board_columns (board, name, position, limit_count, semantic)
    values (board_id, btrim(column_name), new_position, wip_limit, 'other') returning id into saved_id;
  else
    if wip_limit is not null and wip_limit < (
      select count(*) from public.tasks t where t.lane = column_id and t.board = board_id
      and t.deleted_at is null
    ) then raise exception 'The WIP limit is below the number of cards' using errcode = '23514'; end if;
    update public.board_columns c set name = btrim(column_name), position = new_position, limit_count = wip_limit
      where c.id = column_id and c.board = board_id and c.deleted_at is null and c.version = expected
      returning id into saved_id;
    if not found then raise exception 'Column changed. Refresh and retry.' using errcode = '40001'; end if;
  end if;
  return saved_id;
end;
$$;

create function axis_private.destination(board_id uuid, destination_id uuid, moving uuid)
returns public.board_columns language plpgsql set search_path = '' as $$
declare destination_row public.board_columns;
begin
  select * into destination_row from public.board_columns c
    where c.board = board_id and c.id = destination_id and c.deleted_at is null;
  if not found then raise exception 'Column unavailable' using errcode = '23514'; end if;
  if destination_row.limit_count is not null and not exists (
    select 1 from public.tasks t where t.id = moving and t.lane = destination_id
  ) and destination_row.limit_count <= (
    select count(*) from public.tasks t where t.lane = destination_id and t.deleted_at is null
  ) then raise exception 'This column is at its WIP limit' using errcode = '23514'; end if;
  return destination_row;
end;
$$;

create function public.save_task(board_id uuid, task_id uuid, column_id uuid, title_text text,
  body_text text, due_on date, priority_value text, is_blocked boolean, block_reason text,
  github_url text, expected integer default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare saved_id uuid;
declare destination_row public.board_columns;
begin
  perform axis_private.require_board(board_id,'work');
  if task_id is null then
    destination_row := axis_private.destination(board_id, column_id, null);
    insert into public.tasks (board, lane, position, title, body, due, priority, blocked, reason,
      github, creator, completed)
    select board_id, column_id, coalesce(max(t.position), 0) + 1024, btrim(title_text), body_text,
      due_on, priority_value, is_blocked, case when is_blocked then btrim(block_reason) end,
      nullif(github_url, ''), axis_private.actor(),
      case when destination_row.semantic = 'done' then now() end
      from public.tasks t where t.lane = column_id and t.deleted_at is null
    returning id into saved_id;
  else
    update public.tasks t set title = btrim(title_text), body = body_text, due = due_on,
      priority = priority_value, blocked = is_blocked, reason = case when is_blocked then btrim(block_reason) end,
      github = nullif(github_url, '')
    where t.id = task_id and t.board = board_id and t.deleted_at is null and t.version = expected
    returning id into saved_id;
    if not found then raise exception 'Card changed. Refresh and retry.' using errcode = '40001'; end if;
  end if;
  return saved_id;
end;
$$;

create function public.move_task(task_id uuid, column_id uuid, before_id uuid, expected integer)
returns public.tasks language plpgsql security definer set search_path = '' as $$
declare card public.tasks;
declare destination_row public.board_columns;
declare lower_rank bigint;
declare upper_rank bigint;
declare new_rank bigint;
begin
  select * into card from public.tasks where id = task_id and deleted_at is null;
  perform axis_private.require_board(card.board,'work');
  select * into card from public.tasks where id = task_id and deleted_at is null for update;
  if not found or card.version <> expected then
    raise exception 'Card changed. Refresh and retry.' using errcode = '40001';
  end if;
  destination_row := axis_private.destination(card.board, column_id, task_id);

  if before_id = task_id and card.lane = column_id then return card; end if;
  if before_id is not null then
    select t.position into upper_rank from public.tasks t where t.id = before_id
      and t.lane = column_id and t.deleted_at is null;
    if not found then raise exception 'Position changed. Refresh and retry.' using errcode = '40001'; end if;
  end if;
  select max(t.position) into lower_rank from public.tasks t where t.lane = column_id
    and t.id <> task_id and t.deleted_at is null and (upper_rank is null or t.position < upper_rank);
  if upper_rank is not null and lower_rank is not null and upper_rank - lower_rank <= 1 then
    with ranks as (
      select t.id, row_number() over (order by t.position, t.id) * 1024 as position
      from public.tasks t where t.lane = column_id and t.deleted_at is null and t.id <> task_id
    )
    update public.tasks t set position = r.position from ranks r
      where t.id = r.id and t.position <> r.position;
    select t.position into upper_rank from public.tasks t where t.id = before_id;
    select max(t.position) into lower_rank from public.tasks t where t.lane = column_id
      and t.id <> task_id and t.deleted_at is null and t.position < upper_rank;
  end if;
  new_rank := case
    when upper_rank is null then coalesce(lower_rank, 0) + 1024
    when lower_rank is null then upper_rank - 1024
    else lower_rank + (upper_rank - lower_rank) / 2 end;
  update public.tasks t set lane = column_id, position = new_rank,
    completed = case when destination_row.semantic = 'done' then coalesce(t.completed, now()) end
    where t.id = task_id returning * into card;
  return card;
end;
$$;

create function axis_private.assignable(board_id uuid, member_id uuid) returns boolean
language sql stable set search_path = '' as $$
  select axis_private.is_eligible_member(member_id) and exists (
    select 1 from public.boards b where b.id = board_id and case b.kind
      when 'project' then exists (select 1 from public.memberships m
        where m.project = b.project and m.person = member_id and m."end" is null)
      when 'club' then exists (select 1 from public.roles r where r.person = member_id
        and r.role = 'Board' and r.start <= now() and r."end" is null)
      else true end);
$$;

create function public.set_assignment(task_id uuid, member_id uuid, active boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare board_id uuid;
begin
  select t.board into board_id from public.tasks t where t.id = task_id and t.deleted_at is null;
  perform axis_private.require_board(board_id,'work');
  if not axis_private.task_scope(task_id,'work') then
    raise exception 'Access unavailable' using errcode = '42501';
  end if;
  if active then
    if not axis_private.assignable(board_id, member_id) then
      raise exception 'Assignee is unavailable' using errcode = '23514';
    end if;
    insert into public.assignments (task, person, assigned_by) values (task_id, member_id, axis_private.actor())
      on conflict (task, person) where deleted_at is null do nothing;
  else
    update public.assignments set deleted_at = now(), deleted_by = axis_private.actor(),
      purge_at = now() + interval '30 days'
      where task = task_id and person = member_id and deleted_at is null;
  end if;
end;
$$;

create function axis_private.snapshot_credit() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.deleted_at is not null or new.completed is null then
    update public.credits set undone = now() where task = new.id and undone is null;
  elsif old.completed is null then
    insert into public.credits (task, person, completed)
    select new.id, a.person, new.completed from public.assignments a
      where a.task = new.id and a.deleted_at is null on conflict do nothing;
  end if;
  return new;
end;
$$;
create trigger snapshot_credit after update of completed, deleted_at on public.tasks
  for each row execute function axis_private.snapshot_credit();

create function public.set_task_label(task_id uuid, label_id uuid, active boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare board_id uuid;
begin
  select t.board into board_id from public.tasks t where t.id = task_id and t.deleted_at is null;
  perform axis_private.require_board(board_id,'work');
  if not axis_private.task_scope(task_id,'work') or not exists (
    select 1 from public.labels l where l.id = label_id and l.board = board_id and l.deleted_at is null
  ) then raise exception 'Label unavailable' using errcode = '42501'; end if;
  if active then
    insert into public.task_labels (task, label) values (task_id, label_id)
      on conflict (task, label) where deleted_at is null do nothing;
  else
    update public.task_labels set deleted_at = now(), deleted_by = axis_private.actor(),
      purge_at = now() + interval '30 days'
      where task = task_id and label = label_id and deleted_at is null;
  end if;
end;
$$;

create function public.toggle_check(task_id uuid, check_id uuid, done boolean, expected integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not axis_private.task_scope(task_id,'work') then
    raise exception 'Access unavailable' using errcode = '42501';
  end if;
  update public.checks c set checked = done, checked_by = case when done then axis_private.actor() end
    where c.task = task_id and c.id = check_id and c.deleted_at is null and c.version = expected;
  if not found then raise exception 'Checklist changed. Refresh and retry.' using errcode = '40001'; end if;
end;
$$;

create function public.save_comment(task_id uuid, comment_id uuid, message text,
  mentioned_ids uuid[] default '{}', expected integer default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare board_id uuid;
declare saved_id uuid;
declare person_id uuid;
begin
  select t.board into board_id from public.tasks t where t.id = task_id and t.deleted_at is null;
  perform axis_private.require_board(board_id,'work');
  if not axis_private.task_scope(task_id,'work') then
    raise exception 'Access unavailable' using errcode = '42501';
  end if;
  if cardinality(mentioned_ids) > 20 or exists (
    select 1 from unnest(mentioned_ids) as m(person)
    where m.person is null or not axis_private.assignable(board_id, m.person)
  ) then raise exception 'Mention an eligible participant' using errcode = '23514'; end if;
  if comment_id is null then
    insert into public.comments (task, author, body) values (task_id, axis_private.actor(), btrim(message))
      returning id into saved_id;
  else
    update public.comments c set body = btrim(message) where c.id = comment_id and c.task = task_id
      and c.version = expected and c.deleted_at is null
      and (c.author = axis_private.actor() or axis_private.task_scope(task_id,'manage'))
      returning id into saved_id;
    if not found then raise exception 'Comment unavailable or changed' using errcode = '40001'; end if;
  end if;
  update public.mentions set deleted_at = now(), deleted_by = axis_private.actor(),
    purge_at = now() + interval '30 days'
    where comment = saved_id and deleted_at is null and not (person = any(mentioned_ids));
  foreach person_id in array mentioned_ids loop
    insert into public.mentions (comment, person) values (saved_id, person_id)
      on conflict (comment, person) where deleted_at is null do nothing;
  end loop;
  return saved_id;
end;
$$;

create function public.save_task_link(task_id uuid, link_id uuid, link_title text, link_url text,
  expected integer default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare saved_id uuid;
begin
  if not axis_private.task_scope(task_id,'work') then
    raise exception 'Access unavailable' using errcode = '42501';
  end if;
  if link_id is null then
    insert into public.task_links (task, author, title, href)
    values (task_id, axis_private.actor(), btrim(link_title), link_url) returning id into saved_id;
  else
    update public.task_links l set title = btrim(link_title), href = link_url
      where l.task = task_id and l.id = link_id and l.deleted_at is null and l.version = expected
      and (l.author = axis_private.actor() or axis_private.task_scope(task_id,'manage'))
    returning id into saved_id;
    if not found then raise exception 'Link unavailable or changed' using errcode = '40001'; end if;
  end if;
  return saved_id;
end;
$$;

create function public.save_time_entry(task_id uuid, entry_id uuid, work_date date, work_minutes integer,
  expected integer default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare saved_id uuid;
declare subject uuid := axis_private.actor();
begin
  if not axis_private.task_scope(task_id,'work') then
    raise exception 'Access unavailable' using errcode = '42501';
  end if;
  if entry_id is not null and axis_private.is_board() then
    select person into subject from public.time_entries where id = entry_id and task = task_id;
  end if;
  if subject is null then raise exception 'Time entry unavailable' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(subject::text, 751602));
  if work_minutes + (select coalesce(sum(t.minutes),0) from public.time_entries t
      where t.person = subject and t.worked = work_date and t.deleted_at is null
      and t.id is distinct from entry_id) > 1440 then
    raise exception 'Total time exceeds 24 hours for this date' using errcode = '23514';
  end if;
  if entry_id is null then
    insert into public.time_entries (task, person, worked, minutes)
      values (task_id, subject, work_date, work_minutes) returning id into saved_id;
  else
    update public.time_entries t set worked = work_date, minutes = work_minutes
      where t.id = entry_id and t.task = task_id and t.person = subject
      and t.deleted_at is null and t.version = expected returning id into saved_id;
    if not found then raise exception 'Time entry unavailable or changed' using errcode = '40001'; end if;
  end if;
  return saved_id;
end;
$$;

create view public.my_tasks with (security_invoker = true) as
select t.id, t.title, t.board, t.lane, t.due, t.priority, t.blocked, t.version
from public.tasks t join public.assignments a on a.task = t.id
where a.person = (select axis_private.actor()) and (select axis_private.is_member())
  and t.completed is null;
revoke all on public.my_tasks from public, anon;
grant select on public.my_tasks to authenticated;

do $$
declare target regprocedure;
begin
  foreach target in array array[
    'public.create_project(text,text,text,uuid,text)'::regprocedure,
    'public.set_project_member(uuid,uuid,boolean)'::regprocedure,
    'public.configure_project(uuid,uuid,boolean,integer)'::regprocedure,
    'public.save_column(uuid,uuid,text,bigint,integer,integer)'::regprocedure,
    'public.save_task(uuid,uuid,uuid,text,text,date,text,boolean,text,text,integer)'::regprocedure,
    'public.move_task(uuid,uuid,uuid,integer)'::regprocedure,
    'public.set_assignment(uuid,uuid,boolean)'::regprocedure,
    'public.set_task_label(uuid,uuid,boolean)'::regprocedure,
    'public.toggle_check(uuid,uuid,boolean,integer)'::regprocedure,
    'public.save_comment(uuid,uuid,text,uuid[],integer)'::regprocedure,
    'public.save_task_link(uuid,uuid,text,text,integer)'::regprocedure,
    'public.save_time_entry(uuid,uuid,date,integer,integer)'::regprocedure
  ]
  loop
    execute format('revoke all on function %s from public, anon', target);
    execute format('grant execute on function %s to authenticated', target);
  end loop;
end;
$$;

commit;
