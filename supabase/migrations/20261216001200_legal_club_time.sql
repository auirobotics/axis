begin;

-- Legal time changed at 02:00 Casablanca summer time (01:00 UTC).
-- Use the promulgated rule on hosts that still have the previous tzdata.
create function axis_private.club_timezone(instant timestamptz) returns text
language sql immutable set search_path = '' as $$
  select case when instant >= timestamptz '2026-09-20 01:00:00+00'
    then 'UTC' else 'Africa/Casablanca' end;
$$;
revoke all on function axis_private.club_timezone(timestamptz) from public, anon, authenticated;

alter table public.people alter column joined set default (now() at time zone axis_private.club_timezone(now()))::date;
alter table public.memberships alter column start set default (now() at time zone axis_private.club_timezone(now()))::date;

create or replace function public.record_work_view() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not axis_private.is_member() then return; end if;
  insert into public.activity_days (person, visited)
  values (axis_private.actor(), (now() at time zone axis_private.club_timezone(now()))::date)
  on conflict (person, visited) do nothing;
end;
$$;

create or replace function public.activity_summary(week_start date) returns table (visited bigint, eligible bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not axis_private.is_board() then raise exception 'Access unavailable' using errcode = '42501'; end if;
  return query
  select count(*) filter (where exists (select 1 from public.activity_days d where d.person = p.id
      and d.visited >= week_start and d.visited < week_start + 7)), count(*)
  from public.people p join public.identities i on i.person = p.id
  where p.status = 'Active' and p.kind = 'internal' and p.deleted_at is null
    and i.enabled and i.revoked_at is null
    and (i.invited_at at time zone axis_private.club_timezone(i.invited_at))::date <= week_start
    and exists (select 1 from public.roles r where r.person = p.id and r.start <= now()
      and r."end" is null and r.role in ('Member', 'Board'));
end;
$$;

create or replace function public.set_project_member(project_id uuid, member_id uuid, active boolean)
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
    update public.memberships set "end" = (now() at time zone axis_private.club_timezone(now()))::date
      where project = project_id and person = member_id and "end" is null;
  end if;
end;
$$;

create or replace function axis_private.notification_visible(subject uuid, object_type text, object_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select axis_private.recipient_has_role(subject, array['Board','Member','Advisor'])
    and case object_type
      when 'task' then exists (
        select 1 from public.tasks t join public.boards b on b.id = t.board
        left join public.projects p on p.id = b.project
        where t.id = object_id and t.deleted_at is null and b.deleted_at is null
          and case b.kind
            when 'project' then p.deleted_at is null
            when 'event' then axis_private.recipient_has_role(subject,array['Board'])
              or axis_private.assigned_event_task(t.id,subject,true)
            else axis_private.recipient_has_role(subject,array['Board'])
          end)
      when 'company' then axis_private.recipient_has_role(subject,array['Board']) and exists (
        select 1 from public.companies c where c.id = object_id and c.deleted_at is null
          and c.stage not in ('Signed','Declined') and c.follow_up <= (now() at time zone axis_private.club_timezone(now()))::date)
      when 'application' then axis_private.recipient_has_role(subject,array['Board']) and exists (
        select 1 from public.applications a where a.id = object_id and a.stage not in ('Accepted','Rejected'))
      when 'item' then axis_private.recipient_has_role(subject,array['Board']) and exists (
        select 1 from public.items x where x.id = object_id and x.deleted_at is null)
      when 'request' then exists (select 1 from public.requests r where r.id = object_id and r.deleted_at is null
        and (r.requester = subject or axis_private.recipient_has_role(subject,array['Board'])))
      when 'loan' then exists (select 1 from public.loans l where l.id = object_id and l.returned is null
        and (l.borrower = subject or axis_private.recipient_has_role(subject,array['Board'])))
      when 'digest' then object_id = subject
      when 'health' then axis_private.recipient_has_role(subject,array['Board'])
      else false end;
$$;

create or replace function public.queue_daily_digest() returns integer
language plpgsql security definer set search_path = '' as $$
declare local_now timestamp := now() at time zone axis_private.club_timezone(now());
declare today date := local_now::date;
declare inserted_count integer;
begin
  if local_now::time < time '08:00' then return 0; end if;
  insert into public.job_runs (job, local_date, status) values ('digest',today,'succeeded')
    on conflict (job, local_date) do nothing;
  if not found then return 0; end if;

  insert into public.inbox (recipient, kind, target_type, target_id, event_key)
  select a.person, case when t.due < today then 'overdue' else 'due_soon' end, 'task', t.id,
    'task-due:' || today || ':' || t.id
  from public.tasks t join public.assignments a on a.task = t.id and a.deleted_at is null
  join public.boards b on b.id = t.board and b.deleted_at is null
  left join public.projects p on p.id = b.project
  where t.due <= today + 2 and t.completed is null and t.deleted_at is null
    and p.archived_at is null and axis_private.notification_visible(a.person, 'task', t.id)
  on conflict (recipient, event_key) do nothing;

  insert into public.outbox (recipient, event_key, kind, target_type, target_id)
  select distinct i.recipient, 'digest:' || today, 'digest','digest',i.recipient
  from public.inbox i join public.preferences p on p.person = i.recipient and p.digest
  where i.event_key like 'task-due:' || today || ':%' and i.deleted_at is null
  on conflict (recipient, event_key) do nothing;
  get diagnostics inserted_count = row_count;
  return inserted_count;
end;
$$;

create or replace function axis_private.mail_allowed(item public.outbox) returns boolean
language sql stable set search_path = '' as $$
  select axis_private.notification_visible(item.recipient, item.target_type, item.target_id)
    and not exists (select 1 from public.identities i join public.suppressions s on s.identity = i.id
      where i.person = item.recipient and s.cleared is null)
    and case item.kind
      when 'digest' then exists (select 1 from public.preferences p where p.person = item.recipient and p.digest)
        and exists (select 1 from public.inbox i where i.recipient = item.recipient and i.deleted_at is null
          and i.kind in ('overdue','due_soon','follow_up','loan_due','loan_overdue')
          and i.created_at >= date_trunc('day', now(), axis_private.club_timezone(now()))
          and axis_private.notification_visible(i.recipient,i.target_type,i.target_id)
          and (i.target_type <> 'task' or exists (select 1 from public.tasks t join public.assignments a
            on a.task = t.id where t.id = i.target_id and t.completed is null and a.deleted_at is null
            and a.person = i.recipient)))
      when 'assignment' then exists (select 1 from public.assignments a where a.task = item.target_id
        and a.person = item.recipient and a.deleted_at is null and 'assignment:' || a.id = item.event_key)
      when 'mention' then exists (select 1 from public.mentions m join public.comments c on c.id = m.comment
        where c.task = item.target_id and m.person = item.recipient and m.deleted_at is null
          and c.deleted_at is null and 'mention:' || m.id = item.event_key)
      when 'purchase_approved' then exists (select 1 from public.requests r
        where r.id = item.target_id and r.requester = item.recipient and r.state in ('approved','purchased'))
      when 'purchase_rejected' then exists (select 1 from public.requests r
        where r.id = item.target_id and r.requester = item.recipient and r.state = 'rejected')
      else false end;
$$;

create or replace function public.axis_health() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare local_day date := (now() at time zone axis_private.club_timezone(now()))::date;
begin
  if current_setting('role', true) = 'service_role' then
    insert into public.job_runs (job, local_date, status) values ('health',local_day,'succeeded')
      on conflict (job,local_date) do update set status = 'succeeded';
  elsif not axis_private.is_board() then
    raise exception 'Access unavailable' using errcode = '42501';
  end if;
  return jsonb_build_object('checked_at', now(),
    'board_ready', exists (select 1 from public.boards where kind = 'club' and deleted_at is null),
    'failed_deliveries', (select count(*) from public.outbox where state = 'failed'),
    'last_digest', (select max(updated_at) from public.job_runs where job = 'digest' and status = 'succeeded'),
    'last_backup', (select max(updated_at) from public.job_runs where job = 'backup' and status = 'succeeded'));
end;
$$;

create or replace function public.record_axis_backup() returns void
language sql security definer set search_path = '' as $$
  insert into public.job_runs (job, local_date, status)
  values ('backup',(now() at time zone axis_private.club_timezone(now()))::date,'succeeded')
  on conflict (job, local_date) do update set status = 'succeeded';
$$;

create or replace function public.retire_member(member_id uuid, caretaker uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare caller uuid := axis_private.actor();
begin
  perform axis_private.require_fresh_board();
  perform pg_advisory_xact_lock(751601);
  if caretaker is not null and (caretaker = member_id or not axis_private.is_eligible_member(caretaker)) then
    raise exception 'Select a different active caretaker' using errcode = '23514';
  end if;
  if caretaker is null and exists (select 1 from public.projects where lead = member_id and deleted_at is null)
    then raise exception 'Transfer the project lead first' using errcode = '23514'; end if;
  insert into public.memberships (project, person)
    select id, caretaker from public.projects where lead = member_id and deleted_at is null
    on conflict (project, person) where "end" is null do nothing;
  update public.projects set lead = caretaker where lead = member_id and deleted_at is null;
  perform public.change_role(member_id, 'Board', null, false);
  if not axis_private.is_board() and caller <> member_id then
    raise exception 'Access unavailable' using errcode = '42501';
  end if;
  update public.people set status = 'Alumni' where id = member_id and kind = 'internal'
    and status = 'Active' and deleted_at is null;
  if not found then raise exception 'Member unavailable' using errcode = '23514'; end if;
  update public.memberships set "end" = (now() at time zone axis_private.club_timezone(now()))::date
    where person = member_id and "end" is null;
  update public.roles set "end" = now() where person = member_id and "end" is null;
  update public.devices set revoked = now() where person = member_id and revoked is null;
  update public.identities set enabled = false, revoked_at = now() where person = member_id;
  update public.invites v set revoked = now() from public.identities i
    where i.person = member_id and v.identity = i.id and v.revoked is null;
  update public.assignments a set deleted_at = now(), deleted_by = caller, purge_at = now() + interval '30 days'
    from public.tasks t where a.person = member_id and a.deleted_at is null and a.task = t.id
    and t.completed is null and t.deleted_at is null;
  update public.outbox set state = 'suppressed' where recipient = member_id and state in ('queued','failed');
end;
$$;

create or replace function public.prune_axis_metadata() returns void
language sql security definer set search_path = '' as $$
  delete from axis_private.request_counts where bucket < now() - interval '24 hours';
  delete from public.webhook_events where created_at < now() - interval '30 days';
  delete from public.outbox where state in ('sent','failed','suppressed')
    and updated_at < now() - interval '30 days';
  delete from public.activity_days where visited < (now() at time zone axis_private.club_timezone(now()))::date - 30;
  delete from public.audit where created_at < now() - interval '12 months' and action <> 'bootstrap';
  delete from public.applications where (stage = 'Rejected' and decided_at < now() - interval '90 days')
    or (stage = 'Accepted' and decided_at < now() - interval '30 days');
$$;

create or replace function public.decide_purchase_request(request_id uuid, approve boolean, allocation_id uuid,
  decision_comment text, override_note text, expected integer) returns void
language plpgsql security definer set search_path = '' as $$
declare entry public.requests;
declare allocated public.allocations;
declare today date := (now() at time zone axis_private.club_timezone(now()))::date;
declare free_cents bigint;
begin
  if not axis_private.is_board() then raise exception 'Access unavailable' using errcode = '42501'; end if;
  select * into entry from public.requests where id = request_id and deleted_at is null for update;
  if not found then raise exception 'Request unavailable' using errcode = '42501'; end if;
  if not coalesce(length(btrim(decision_comment)) between 1 and 5000,false) then
    raise exception 'A decision comment is required' using errcode = '23514';
  end if;
  if entry.state = (case when approve then 'approved' else 'rejected' end)
    and entry.response = btrim(decision_comment) then return; end if;
  if entry.version <> expected or entry.state <> 'pending' then
    raise exception 'Request unavailable or changed' using errcode = '40001';
  end if;
  if approve then
    select * into allocated from public.allocations a where a.id = allocation_id
      and a.project = entry.project and a.deleted_at is null and today between a.starts and a.ends for update;
    if not found then raise exception 'Select a current allocation for this project' using errcode = '23514'; end if;
    select available into free_cents from axis_private.balance(allocated.id);
    if free_cents < entry.cost then perform axis_private.finance_override(request_id,override_note); end if;
    insert into public.commitments (request,allocation,reserved,override_reason,approved_by)
      values (request_id,allocated.id,entry.cost,case when free_cents < entry.cost then btrim(override_note) end,
        axis_private.actor());
  end if;
  update public.requests set state = case when approve then 'approved' else 'rejected' end,
    response = btrim(decision_comment), decided_by = axis_private.actor(), decided_at = now()
    where id = request_id;
end;
$$;

create or replace function axis_private.loan_digest() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.job <> 'digest' then return new; end if;
  insert into public.inbox (recipient,kind,target_type,target_id,event_key)
  select l.borrower,'loan_due','loan',l.id,'loan-due:' || new.local_date || ':' || l.id
    from public.loans l where l.returned is null and (l.due at time zone axis_private.club_timezone(l.due))::date <= new.local_date+2
      and axis_private.notification_visible(l.borrower,'loan',l.id)
  union all
  select distinct r.person,'loan_overdue','loan',l.id,'loan-due:' || new.local_date || ':' || l.id
    from public.loans l cross join public.roles r where l.returned is null and l.due < now()
      and r.role = 'Board' and r."end" is null and axis_private.notification_visible(r.person,'loan',l.id)
  on conflict (recipient,event_key) do nothing;
  insert into public.outbox (recipient,event_key,kind,target_type,target_id)
  select distinct i.recipient,'digest:' || new.local_date,'digest','digest',i.recipient
  from public.inbox i join public.preferences p on p.person = i.recipient and p.digest
  where i.event_key like 'loan-due:' || new.local_date || ':%' and i.deleted_at is null
  on conflict (recipient,event_key) do nothing;
  return new;
end;
$$;

create or replace function public.contribution_summary(member_id uuid, from_day date, to_day date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if to_day < from_day or not (axis_private.is_board() or
    (axis_private.is_member() and member_id = axis_private.actor())) then
    raise exception 'Summary unavailable' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'tasks',(select count(distinct c.task) from public.credits c where c.person = member_id
      and c.undone is null and (c.completed at time zone axis_private.club_timezone(c.completed))::date between from_day and to_day),
    'minutes',(select sum(t.minutes) from public.time_entries t
      where t.person = member_id and t.deleted_at is null and t.worked between from_day and to_day),
    'events',(select count(distinct e.id) from public.credits c join public.tasks t on t.id = c.task
      join public.boards b on b.id = t.board join public.events e on e.id = b.event where c.person = member_id
      and c.undone is null and e.status = 'Done' and e.deleted_at is null
      and (e.starts at time zone axis_private.club_timezone(e.starts))::date between from_day and to_day),
    'projects',(select count(distinct m.project) from public.memberships m where m.person = member_id
      and m.start <= to_day and (m."end" is null or m."end" >= from_day)));
end;
$$;

commit;
