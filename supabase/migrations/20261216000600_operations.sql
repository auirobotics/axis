begin;

create table public.event_templates (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 140),
  steps text[] not null check (cardinality(steps) between 1 and 30),
  active boolean not null default true
);
create unique index single_event_template on public.event_templates (active) where active;

create table public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 180),
  starts timestamptz not null,
  ends timestamptz not null check (ends > starts),
  room text not null check (length(btrim(room)) between 1 and 160),
  organiser uuid not null references public.people,
  audience text not null check (length(audience) <= 400),
  expected integer not null check (expected >= 0),
  budget bigint not null check (budget >= 0),
  status text not null check (status in ('Idea','Planning','Approved','Done','Cancelled')),
  template uuid not null references public.event_templates,
  approved_by uuid references public.people,
  approved_at timestamptz,
  attended integer check (attended >= 0),
  report public.axis_https,
  sequence integer not null default 0,
  check ((approved_at is null) = (approved_by is null))
);
alter table public.boards add foreign key (event) references public.events;

create table public.meetings (
  id uuid primary key default gen_random_uuid(),
  held timestamptz not null,
  agenda text not null check (length(btrim(agenda)) between 1 and 10000),
  minutes text not null check (length(minutes) <= 25000),
  board_only boolean not null default true
);
create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  meeting uuid not null references public.meetings,
  person uuid not null references public.people,
  present boolean not null default false,
  unique (meeting, person)
);
create table public.decisions (
  id uuid primary key default gen_random_uuid(),
  meeting uuid not null references public.meetings,
  body text not null check (length(btrim(body)) between 1 and 5000),
  action_task uuid unique references public.tasks
);

create table public.applications (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  email text not null unique check (length(email) <= 254 and email = lower(btrim(email))
    and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
  major text not null check (length(btrim(major)) between 1 and 100),
  grad_year integer not null check (grad_year between 1980 and 2200),
  teams text[] not null check (cardinality(teams) between 1 and 5 and teams <@
    array['Mechanical','Electronics','Software','Design','Outreach']),
  skills text not null check (length(skills) <= 4000),
  notice_revision text not null check (length(notice_revision) between 1 and 80),
  acknowledged_at timestamptz not null default now(),
  stage text not null default 'New' check (stage in ('New','Reviewed','Interview','Accepted','Rejected')),
  decided_at timestamptz,
  decided_by uuid references public.people,
  linked_identity uuid references public.identities,
  linked_invite uuid references public.invites
);

create table public.imports (
  id uuid primary key default gen_random_uuid(),
  file_hash text not null unique check (file_hash ~ '^[0-9a-f]{64}$'),
  actor uuid not null references public.people,
  valid integer not null check (valid >= 0),
  rejected integer not null check (rejected >= 0),
  committed timestamptz
);
create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 180),
  sector text check (length(sector) <= 140),
  stage text not null default 'To contact' check (stage in
    ('To contact','Emailed','Replied','Meeting','Negotiating','Signed','Declined')),
  package text check (package in ('Platinum','Gold','Silver','In-kind','Custom')),
  offer bigint check (offer >= 0),
  terms text check (length(terms) <= 4000),
  owner uuid not null references public.people,
  follow_up date,
  notes text not null default '' check (length(notes) <= 12000),
  import_id uuid references public.imports,
  check (package is null or
    (package = 'Platinum' and (offer is null or offer >= 4500000)) or
    (package = 'Gold' and (offer is null or offer >= 2500000)) or
    (package = 'Silver' and (offer is null or offer >= 700000)) or
    (package = 'In-kind' and offer is null and length(btrim(coalesce(terms,''))) > 0) or
    (package = 'Custom' and length(btrim(coalesce(terms,''))) > 0)),
  check (stage <> 'Signed' or (package is not null and (package = 'In-kind' or offer is not null)))
);
create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  company uuid not null references public.companies,
  name text not null check (length(btrim(name)) between 1 and 140),
  email text not null check (length(email) <= 254 and email = lower(btrim(email))
    and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
  identity uuid references public.identities
);
create table public.correspondence (
  id uuid primary key default gen_random_uuid(),
  contact uuid not null references public.contacts,
  direction text not null check (direction in ('inbound','outbound')),
  sent timestamptz not null,
  subject text not null check (length(btrim(subject)) between 1 and 240),
  summary text not null check (length(btrim(summary)) between 1 and 5000),
  logged_by uuid not null references public.people
);

do $$
declare target text;
begin
  foreach target in array array['event_templates','events','meetings','attendance','decisions','applications',
    'imports','companies','contacts','correspondence'] loop
    perform axis_private.prepare_table(('public.' || target)::regclass,
      target not in ('imports','applications'));
    execute format('grant select on public.%I to authenticated',target);
    execute format('create trigger axis_audit after insert or update or delete on public.%I
      for each row execute function axis_private.log_change()',target);
  end loop;
end;
$$;

create unique index companies_name on public.companies (lower(btrim(name))) where deleted_at is null;
create unique index contacts_email on public.contacts (company, email) where deleted_at is null;
create index contacts_match_email on public.contacts (email) where deleted_at is null;
create index companies_follow_up on public.companies (follow_up)
  where deleted_at is null and stage not in ('Signed','Declined');

do $$
declare target text;
begin
  foreach target in array array['event_templates','events','companies'] loop
    execute format('create policy %I on public.%I for select to authenticated
      using (deleted_at is null and (select axis_private.is_board()))',target || '_read',target);
  end loop;
end;
$$;

create policy imports_read on public.imports for select to authenticated using ((select axis_private.is_board()));
create policy applications_read on public.applications for select to authenticated using ((select axis_private.is_board()));
create policy contacts_read on public.contacts for select to authenticated using (
  deleted_at is null and (select axis_private.is_board()) and exists (select 1 from public.companies c where c.id = company));
create policy correspondence_read on public.correspondence for select to authenticated using (
  deleted_at is null and (select axis_private.is_board()) and exists (select 1 from public.contacts c where c.id = contact));

create function axis_private.meeting_read(meeting_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.meetings m where m.id = meeting_id and m.deleted_at is null
    and ((select axis_private.is_board()) or ((select axis_private.is_internal()) and not m.board_only
      and exists (select 1 from public.attendance a where a.meeting = m.id
        and a.person = (select axis_private.actor()) and a.deleted_at is null))));
$$;
grant execute on function axis_private.meeting_read(uuid) to authenticated;
create policy meetings_read on public.meetings for select to authenticated
  using (axis_private.meeting_read(id));
create policy decisions_read on public.decisions for select to authenticated
  using (deleted_at is null and axis_private.meeting_read(meeting));
create policy attendance_read on public.attendance for select to authenticated
  using (deleted_at is null and axis_private.meeting_read(meeting)
    and ((select axis_private.is_board()) or person = (select axis_private.actor())));

insert into public.event_templates (title,steps) values ('AUI event plan',array[
  'Submit the AUI pre-event form','Book the room','Get approval','Plan the budget',
  'Make and post the poster','Register attendees','Run the event','Take attendance',
  'Collect photos with consent','Write the post-event report']);

create function public.save_event_template(template_title text, ordered_steps text[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare new_id uuid;
begin
  if not axis_private.is_board() then raise exception 'Access unavailable' using errcode = '42501'; end if;
  if exists (select 1 from unnest(ordered_steps) step where step is null or length(btrim(step)) not between 1 and 200)
    then raise exception 'Each template step needs a title' using errcode = '23514'; end if;
  perform pg_advisory_xact_lock(751606);
  update public.event_templates set active = false where active;
  insert into public.event_templates (title,steps) values (template_title, ordered_steps) returning id into new_id;
  return new_id;
end;
$$;

create function public.save_event(event_id uuid, details jsonb, expected_version integer default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare template_row public.event_templates;
declare current_event public.events;
declare event_board uuid;
declare backlog uuid;
declare new_status text := details->>'status';
declare subject uuid := axis_private.actor();
begin
  if not axis_private.is_board() then raise exception 'Access unavailable' using errcode = '42501'; end if;
  if not axis_private.is_eligible_member((details->>'organiser')::uuid) then
    raise exception 'Select an active organiser' using errcode = '23514';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(event_id::text, 751606));
  select * into current_event from public.events e where e.id = event_id and e.deleted_at is null for update;
  if expected_version is null then
    if found then return current_event.id; end if;
    if new_status not in ('Idea','Planning') then
      raise exception 'Start the event as Idea or Planning' using errcode = '23514';
    end if;
    select * into strict template_row from public.event_templates t where t.active and t.deleted_at is null;
    insert into public.events (id,title,starts,ends,room,organiser,audience,expected,budget,status,template)
    values (event_id, btrim(details->>'title'),(details->>'starts')::timestamptz,(details->>'ends')::timestamptz,
      btrim(details->>'room'),(details->>'organiser')::uuid,details->>'audience',
      (details->>'expected')::integer,(details->>'budget')::bigint,new_status,template_row.id);
    insert into public.boards (kind,event) values ('event',event_id) returning id into event_board;
    select id into strict backlog from public.board_columns where board = event_board and semantic = 'backlog';
    insert into public.tasks (board,lane,position,title,creator)
    select event_board, backlog, position * 1024, title, subject
    from unnest(template_row.steps) with ordinality as steps(title,position);
  else
    if not found or current_event.version <> expected_version then
      raise exception 'Event changed. Refresh and retry.' using errcode = '40001';
    end if;
    if new_status = 'Done' and current_event.approved_at is null then
      raise exception 'Approve the event before completing it' using errcode = '23514';
    end if;
    update public.events e set title = btrim(details->>'title'), starts = (details->>'starts')::timestamptz,
      ends = (details->>'ends')::timestamptz,room = btrim(details->>'room'), organiser = (details->>'organiser')::uuid,
      audience = details->>'audience', expected = (details->>'expected')::integer, budget = (details->>'budget')::bigint,
      status = new_status, attended = (details->>'attended')::integer, report = nullif(details->>'report',''),
      approved_at = case when new_status = 'Approved' and e.status <> 'Approved' then now() else e.approved_at end,
      approved_by = case when new_status = 'Approved' and e.status <> 'Approved' then subject else e.approved_by end,
      sequence = e.sequence + case when row(e.starts,e.ends,e.room,e.title,e.status) is distinct from
        row((details->>'starts')::timestamptz,(details->>'ends')::timestamptz,btrim(details->>'room'),
          btrim(details->>'title'),new_status) then 1 else 0 end
    where e.id = event_id;
  end if;
  return event_id;
end;
$$;

create function axis_private.assigned_event_task(task_id uuid, reader uuid, for_progress boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select axis_private.recipient_has_role(reader,array['Member','Board']) and exists (
    select 1 from public.tasks t join public.boards b on b.id = t.board
    join public.events e on e.id = b.event join public.assignments a on a.task = t.id
    where t.id = task_id and t.deleted_at is null and b.deleted_at is null and e.deleted_at is null
      and a.person = reader and a.deleted_at is null
      and (not for_progress or e.status not in ('Done','Cancelled'))
  );
$$;

create function public.event_calendar() returns table(id uuid,title text,starts timestamptz,ends timestamptz,
  room text,cancelled boolean,sequence integer)
language sql stable security definer set search_path = '' as $$
  select e.id,e.title,e.starts,e.ends,e.room,e.status = 'Cancelled',e.sequence
  from public.events e where e.deleted_at is null and (
    (select axis_private.is_board()) or (e.approved_at is not null and e.status in ('Approved','Done','Cancelled')
    and (axis_private.has_role(array['Advisor']) or (
      (select axis_private.is_member()) and exists (select 1 from public.boards b
        join public.tasks t on t.board = b.id where b.event = e.id
          and axis_private.assigned_event_task(t.id,(select axis_private.actor()), false))
    )))) order by e.starts,e.id;
$$;

create function public.helper_task(task_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id',t.id,'title',t.title,'body',t.body,'due',t.due,
    'blocked',t.blocked,'reason',t.reason,'completed',t.completed,'version',t.version,
    'status',c.semantic,
    'checks',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'body',x.body,
      'checked',x.checked,'version',x.version) order by x.position,x.id)
      from public.checks x where x.task = t.id and x.deleted_at is null),'[]'),
    'comments',coalesce((select jsonb_agg(jsonb_build_object('body',x.body,'created_at',x.created_at)
      order by x.created_at,x.id) from public.comments x where x.task = t.id and x.deleted_at is null),'[]'))
  from public.tasks t join public.board_columns c on c.id = t.lane
  where t.id = task_id and axis_private.assigned_event_task(task_id,axis_private.actor(),false);
$$;

create function public.helper_progress(task_id uuid, change jsonb, expected integer) returns void
language plpgsql security definer set search_path = '' as $$
declare subject uuid := axis_private.actor();
declare card public.tasks;
declare target public.board_columns;
declare desired text := change->>'status';
begin
  if not axis_private.assigned_event_task(task_id,subject,true) then
    raise exception 'Access unavailable' using errcode = '42501';
  end if;
  select * into card from public.tasks where id = task_id;
  perform 1 from public.boards where id = card.board for update;
  select * into card from public.tasks where id = task_id for update;
  if card.version <> expected or not axis_private.assigned_event_task(task_id,subject,true) then
    raise exception 'Card changed. Refresh and retry.' using errcode = '40001';
  end if;
  if desired is not null then
    if desired not in ('todo','doing','review','done') then
      raise exception 'Choose a valid status' using errcode = '23514';
    end if;
    select * into target from public.board_columns c where c.board = card.board
      and c.semantic = desired and c.deleted_at is null order by c.position limit 1;
    target := axis_private.destination(card.board,target.id,task_id);
    update public.tasks t set lane = target.id, position = case when target.id = card.lane then card.position else
        (select coalesce(max(x.position),0) + 1024 from public.tasks x where x.lane = target.id and x.deleted_at is null) end,
      completed = case when desired = 'done' then coalesce(t.completed,now()) end where t.id = task_id;
  end if;
  if change ? 'blocked' then
    update public.tasks set blocked = (change->>'blocked')::boolean,
      reason = case when (change->>'blocked')::boolean then btrim(change->>'reason') end where id = task_id;
  end if;
  if change ? 'check' then
    update public.checks c set checked = (change->>'checked')::boolean,
      checked_by = case when (change->>'checked')::boolean then subject end
    where c.id = (change->>'check')::uuid and c.task = task_id and c.deleted_at is null
      and c.version = (change->>'check_version')::integer;
    if not found then raise exception 'Checklist changed. Refresh and retry.' using errcode = '40001'; end if;
  end if;
  if change ? 'comment' then
    insert into public.comments (task,author,body) values (task_id,subject,btrim(change->>'comment'));
  end if;
end;
$$;

create function public.helper_assignments()
returns table (id uuid,title text,due date,priority text,version integer)
language sql stable security definer set search_path = '' as $$
  select t.id,t.title,t.due,t.priority,t.version
  from public.assignments a join public.tasks t on t.id = a.task
  where a.person = (select axis_private.actor()) and a.deleted_at is null and t.completed is null
    and axis_private.assigned_event_task(t.id,a.person,true) and not (select axis_private.is_board());
$$;

create function public.save_meeting(meeting_id uuid, details jsonb, attendee_ids uuid[], expected integer default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare saved uuid;
declare attendee uuid;
declare subject uuid := axis_private.actor();
begin
  if not axis_private.is_board() then raise exception 'Access unavailable' using errcode = '42501'; end if;
  if cardinality(attendee_ids) > 200 or exists (
    select 1 from unnest(attendee_ids) p where not axis_private.recipient_has_role(p,array['Board','Member','Advisor'])
  ) then raise exception 'Select active internal attendees' using errcode = '23514'; end if;
  if meeting_id is null then
    insert into public.meetings (held,agenda,minutes,board_only)
    values ((details->>'held')::timestamptz,details->>'agenda',details->>'minutes',
      (details->>'board_only')::boolean) returning id into saved;
  else
    update public.meetings m set held = (details->>'held')::timestamptz, agenda = details->>'agenda',
      minutes = details->>'minutes', board_only = (details->>'board_only')::boolean
      where m.id = meeting_id and m.deleted_at is null and m.version = expected returning id into saved;
    if not found then raise exception 'Meeting changed. Refresh and retry.' using errcode = '40001'; end if;
  end if;
  update public.attendance set deleted_at = now(), deleted_by = subject, purge_at = now() + interval '30 days'
    where meeting = saved and deleted_at is null and not person = any(attendee_ids);
  foreach attendee in array attendee_ids loop
    insert into public.attendance (meeting,person) values (saved,attendee)
      on conflict (meeting,person) do update set deleted_at = null,deleted_by = null,purge_at = null;
  end loop;
  return saved;
end;
$$;

grant update (present) on public.attendance to authenticated;
grant insert (meeting,body), update (body) on public.decisions to authenticated;
create policy attendance_edit on public.attendance for update to authenticated
  using (deleted_at is null and (select axis_private.is_board()) and axis_private.meeting_read(meeting))
  with check (deleted_at is null and (select axis_private.is_board()) and axis_private.meeting_read(meeting));
create policy decisions_add on public.decisions for insert to authenticated with check (
  deleted_at is null and (select axis_private.is_board()) and axis_private.meeting_read(meeting));
create policy decisions_edit on public.decisions for update to authenticated
  using (deleted_at is null and (select axis_private.is_board()) and axis_private.meeting_read(meeting))
  with check (deleted_at is null and (select axis_private.is_board()) and axis_private.meeting_read(meeting));

create function public.convert_decision(decision_id uuid, lane_id uuid, title_text text, instructions text,
  due_on date, assignees uuid[], reviewed boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare existing uuid;
declare parent uuid;
declare destination public.boards;
declare member_id uuid;
begin
  if not axis_private.is_board() then raise exception 'Access unavailable' using errcode = '42501'; end if;
  select d.action_task,d.meeting into existing,parent from public.decisions d
    where d.id = decision_id and d.deleted_at is null for update;
  if not found or not axis_private.meeting_read(parent) then
    raise exception 'Decision unavailable' using errcode = '42501';
  end if;
  if existing is not null then return existing; end if;
  select b.* into destination from public.boards b join public.board_columns c on c.board = b.id
    where c.id = lane_id and c.deleted_at is null and b.deleted_at is null;
  if not found then raise exception 'Choose an available destination' using errcode = '23514'; end if;
  if destination.kind <> 'club' and not reviewed and
      exists (select 1 from public.meetings m where m.id = parent and m.board_only) then
    raise exception 'Review the neutral instructions before sharing' using errcode = '23514';
  end if;
  existing := public.save_task(destination.id,null,lane_id,title_text,instructions,due_on,'Medium',false,null,null,null);
  foreach member_id in array assignees loop
    perform public.set_assignment(existing,member_id,true);
  end loop;
  update public.decisions set action_task = existing where id = decision_id;
  return existing;
end;
$$;

create function public.submit_axis_application(details jsonb, notice text) returns void
language sql security definer set search_path = '' as $$
  insert into public.applications (name,email,major,grad_year,teams,skills,notice_revision)
  select btrim(details->>'name'),lower(btrim(details->>'email')),btrim(details->>'major'),
    (details->>'grad_year')::integer,array(select jsonb_array_elements_text(details->'teams')),
    details->>'skills',notice where (details->>'acknowledged')::boolean
  on conflict (email) do nothing;
$$;

create function public.review_application(application_id uuid, stage_name text, expected integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare entry public.applications;
declare identity_row public.identities;
declare invitation uuid;
begin
  if not axis_private.is_board() or (stage_name = 'Accepted' and not axis_private.is_fresh()) then
    raise exception 'Access unavailable' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(751601);
  select * into entry from public.applications a where a.id = application_id for update;
  if not found then raise exception 'Application unavailable' using errcode = '42501'; end if;
  if entry.stage = stage_name and stage_name in ('Accepted','Rejected') then return entry.linked_invite; end if;
  if entry.version <> expected then raise exception 'Application changed. Refresh and retry.' using errcode = '40001'; end if;
  if entry.stage in ('Accepted','Rejected') or not (
    (entry.stage = 'New' and stage_name in ('Reviewed','Rejected'))
    or (entry.stage = 'Reviewed' and stage_name in ('Interview','Rejected'))
    or (entry.stage = 'Interview' and stage_name in ('Accepted','Rejected'))
  ) then raise exception 'Choose the next review stage' using errcode = '23514'; end if;
  if stage_name = 'Accepted' then
    select * into identity_row from public.identities where email = entry.email;
    if found then
      if not identity_row.enabled or identity_row.revoked_at is not null or not exists (
        select 1 from public.people p where p.id = identity_row.person
          and p.status = 'Active' and p.kind = 'internal' and p.erased_at is null and p.deleted_at is null
      ) then raise exception 'Review the existing identity first' using errcode = '23514'; end if;
    else
      invitation := axis_private.issue_identity(entry.email,entry.name,'Member',null,axis_private.actor());
      select * into identity_row from public.identities where email = entry.email;
      update public.profiles set major = entry.major, grad_year = entry.grad_year
        where person = identity_row.person;
    end if;
  end if;
  update public.applications set stage = stage_name,
    decided_at = case when stage_name in ('Accepted','Rejected') then now() end,
    decided_by = case when stage_name in ('Accepted','Rejected') then axis_private.actor() end,
    linked_identity = identity_row.id, linked_invite = invitation where id = entry.id;
  return invitation;
end;
$$;

create function public.save_company(company_id uuid, details jsonb, expected integer default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare saved uuid;
declare stage_name text := details->>'stage';
declare owner_id uuid := (details->>'owner')::uuid;
begin
  if not axis_private.is_board() then raise exception 'Access unavailable' using errcode = '42501'; end if;
  if not axis_private.recipient_has_role(owner_id,array['Board']) then
    raise exception 'Select a Board officer to own follow-up' using errcode = '23514';
  end if;
  if company_id is null then
    insert into public.companies (name,sector,stage,package,offer,terms,owner,follow_up,notes)
    values (btrim(details->>'name'),details->>'sector',stage_name,nullif(details->>'package',''),
      (details->>'offer')::bigint,details->>'terms',owner_id,(details->>'follow_up')::date,
      coalesce(details->>'notes','')) returning id into saved;
  else
    if exists (select 1 from public.companies c where c.id = company_id and c.stage in ('Signed','Declined'))
      and stage_name not in ('Signed','Declined') and details->>'follow_up' is null then
      raise exception 'Set the next follow-up before reopening' using errcode = '23514';
    end if;
    update public.companies set name = btrim(details->>'name'),sector = details->>'sector',stage = stage_name,
      package = nullif(details->>'package',''),offer = (details->>'offer')::bigint,terms = details->>'terms',
      owner = owner_id,follow_up = (details->>'follow_up')::date,notes = coalesce(details->>'notes','')
      where id = company_id and deleted_at is null and version = expected returning id into saved;
    if not found then raise exception 'Company changed. Refresh and retry.' using errcode = '40001'; end if;
  end if;
  return saved;
end;
$$;

grant insert (company,name,email), update (name,email) on public.contacts to authenticated;
grant insert (contact,direction,sent,subject,summary,logged_by), update (direction,sent,subject,summary)
  on public.correspondence to authenticated;
create policy contacts_add on public.contacts for insert to authenticated with check (
  deleted_at is null and (select axis_private.is_board()) and exists (select 1 from public.companies c where c.id = company));
create policy contacts_edit on public.contacts for update to authenticated
  using (deleted_at is null and (select axis_private.is_board()) and exists (select 1 from public.companies c where c.id = company))
  with check (deleted_at is null and (select axis_private.is_board()) and exists (select 1 from public.companies c where c.id = company));
create policy correspondence_add on public.correspondence for insert to authenticated with check (
  deleted_at is null and logged_by = (select axis_private.actor()) and (select axis_private.is_board())
    and exists (select 1 from public.contacts c where c.id = contact));
create policy correspondence_edit on public.correspondence for update to authenticated
  using (deleted_at is null and (select axis_private.is_board()) and exists (select 1 from public.contacts c where c.id = contact))
  with check (deleted_at is null and (select axis_private.is_board()) and exists (select 1 from public.contacts c where c.id = contact));

revoke all on function axis_private.meeting_read(uuid), axis_private.assigned_event_task(uuid,uuid,boolean)
  from public, anon, authenticated;
grant execute on function axis_private.meeting_read(uuid) to authenticated;
revoke all on function public.submit_axis_application(jsonb,text) from public, anon, authenticated;
grant execute on function public.submit_axis_application(jsonb,text) to service_role;

do $$
declare target regprocedure;
begin
  foreach target in array array[
    'public.save_event_template(text,text[])'::regprocedure,
    'public.save_event(uuid,jsonb,integer)'::regprocedure,
    'public.event_calendar()'::regprocedure,
    'public.helper_task(uuid)'::regprocedure,
    'public.helper_progress(uuid,jsonb,integer)'::regprocedure,
    'public.helper_assignments()'::regprocedure,
    'public.save_meeting(uuid,jsonb,uuid[],integer)'::regprocedure,
    'public.convert_decision(uuid,uuid,text,text,date,uuid[],boolean)'::regprocedure,
    'public.review_application(uuid,text,integer)'::regprocedure,
    'public.save_company(uuid,jsonb,integer)'::regprocedure
  ] loop
    execute format('revoke all on function %s from public, anon', target);
    execute format('grant execute on function %s to authenticated', target);
  end loop;
end;
$$;
commit;
