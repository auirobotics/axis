begin;

create function axis_private.require_fresh_board() returns void
language plpgsql set search_path = '' as $$
begin
  if not axis_private.is_board() or not axis_private.is_fresh() then
    raise exception 'Confirm a fresh sign-in to continue' using errcode = '42501';
  end if;
end;
$$;

create function axis_private.issue_identity(normal_email text, display_name text, initial_role text,
  office_name text, by_person uuid)
returns uuid language plpgsql set search_path = '' as $$
declare subject uuid;
declare identity_id uuid;
declare invite_id uuid;
begin
  perform pg_advisory_xact_lock(751601);
  select i.id, i.person into identity_id, subject
    from public.identities i where i.email = lower(btrim(normal_email));
  if identity_id is not null then
    if not exists (select 1 from public.identities i join public.people p on p.id = i.person
        where i.id = identity_id and i.enabled and i.revoked_at is null
        and p.status = 'Active' and p.deleted_at is null and p.erased_at is null) then
      raise exception 'Review the existing identity' using errcode = '23514';
    end if;
    if exists (select 1 from public.invites v where v.identity = identity_id
        and v.accepted is not null and v.revoked is null and v.deleted_at is null) then
      raise exception 'This identity is already active' using errcode = '23514';
    end if;
  else
    insert into public.people (name, kind) values (btrim(display_name),
      case when initial_role = 'Sponsor' then 'external' else 'internal' end)
      returning id into subject;
    insert into public.identities (person, email) values (subject, lower(btrim(normal_email)))
      returning id into identity_id;
    insert into public.roles (person, role, office) values (subject, initial_role, office_name);
    if initial_role <> 'Sponsor' then
      insert into public.profiles (person) values (subject);
      insert into public.preferences (person) values (subject);
    end if;
  end if;

  select v.id into invite_id from public.invites v where v.identity = identity_id
    and v.revoked is null and v.accepted is null and v.deleted_at is null;
  if invite_id is null then
    insert into public.invites (identity, issuer, expires) values
      (identity_id, coalesce(by_person, subject), now() + interval '7 days') returning id into invite_id;
  else
    update public.invites set expires = greatest(expires, now() + interval '7 days')
      where id = invite_id;
  end if;
  return invite_id;
end;
$$;

create function public.bootstrap_axis(email_address text, display_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare invite_id uuid;
begin
  perform pg_advisory_xact_lock(751601);
  if exists (select 1 from public.identities) or exists (select 1 from public.roles)
    or exists (select 1 from public.audit where action = 'bootstrap') then
    raise exception 'Axis is already bootstrapped' using errcode = '42501';
  end if;
  invite_id := axis_private.issue_identity(email_address, display_name, 'Board', 'President', null);
  insert into public.audit (action, object_type, object_id) values ('bootstrap', 'invites', invite_id);
  return invite_id;
end;
$$;

create function public.issue_invite(email_address text, display_name text, initial_role text,
  office_name text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  perform axis_private.require_fresh_board();
  if initial_role is null or initial_role not in ('Board','Member','Advisor') then
    raise exception 'Choose an internal role' using errcode = '23514';
  end if;
  return axis_private.issue_identity(email_address, display_name, initial_role, office_name, axis_private.actor());
end;
$$;

create function public.login_identity(email_address text)
returns table(identity uuid, auth_id uuid, email text, invitation uuid, send_invitation boolean)
language sql stable security definer set search_path = '' as $$
  select i.id, i.auth_id, i.email, v.id, v.accepted is null
  from public.identities i join public.people p on p.id = i.person
  join lateral (
    select x.id, x.accepted from public.invites x
    where x.identity = i.id and x.revoked is null and x.deleted_at is null
      and (x.accepted is not null or x.expires > now())
    order by (x.accepted is not null) desc, x.created_at desc limit 1
  ) v on true
  where i.email = lower(btrim(email_address)) and i.enabled and i.revoked_at is null
    and p.status = 'Active' and p.deleted_at is null and p.erased_at is null
    and not exists (select 1 from public.suppressions s where s.identity = i.id and s.cleared is null)
    and exists (select 1 from public.roles r where r.person = p.id and r.start <= now()
      and r."end" is null and ((p.kind = 'external') = (r.role = 'Sponsor')));
$$;

create function public.bind_login_identity(identity_id uuid, auth_subject uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.identities i set auth_id = auth_subject
  from auth.users u where i.id = identity_id and u.id = auth_subject and lower(u.email) = i.email
    and i.enabled and i.revoked_at is null and (i.auth_id is null or i.auth_id = auth_subject);
  return found;
end;
$$;

create function public.change_role(member_id uuid, role_name text, office_name text, active boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform axis_private.require_fresh_board();
  perform pg_advisory_xact_lock(751601);
  if role_name is null or role_name not in ('Board','Member','Advisor') or not exists (
    select 1 from public.people p join public.identities i on i.person = p.id
    where p.id = member_id and p.kind = 'internal' and p.status = 'Active'
      and p.deleted_at is null and p.erased_at is null and i.enabled and i.revoked_at is null
  ) then raise exception 'Select an active internal identity and role' using errcode = '23514'; end if;
  if active then
    if role_name = 'Board' and not exists (
      select 1 from public.roles r where r.person = member_id and r.role = 'Board'
        and r.office = office_name and r."end" is null
    ) then
      update public.roles set "end" = now() where person = member_id and role = 'Board' and "end" is null;
    end if;
    insert into public.roles (person, role, office) values (member_id, role_name, office_name)
      on conflict (person, role) where "end" is null do nothing;
  else
    if role_name = 'Board' and exists (
      select 1 from public.roles where person = member_id and role = 'Board' and "end" is null
    ) and not exists (
      select 1 from public.roles r join public.people p on p.id = r.person
      join public.identities i on i.person = p.id
      where r.person <> member_id and r.role = 'Board' and r."end" is null and r.start <= now()
        and p.status = 'Active' and p.deleted_at is null and p.erased_at is null
        and i.enabled and i.revoked_at is null
        and exists (select 1 from public.invites v where v.identity = i.id and v.accepted is not null
          and v.revoked is null and v.deleted_at is null)
    ) then raise exception 'Keep at least one active Board officer' using errcode = '23514'; end if;
    if role_name in ('Board','Member') and exists (
      select 1 from public.projects p where p.lead = member_id and p.deleted_at is null
    ) and not exists (
      select 1 from public.roles r where r.person = member_id and r.role <> role_name
        and r.role in ('Board','Member') and r."end" is null and r.start <= now()
    ) then raise exception 'Transfer the project lead first' using errcode = '23514'; end if;
    update public.roles set "end" = now() where person = member_id and role = role_name and "end" is null;
  end if;
  update public.devices set revoked = now() where person = member_id and revoked is null;
end;
$$;

create function public.retire_member(member_id uuid, caretaker uuid) returns void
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
  update public.memberships set "end" = (now() at time zone 'Africa/Casablanca')::date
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

create function public.trash_work(object_type text, object_id uuid, expected integer)
returns void language plpgsql security definer set search_path = '' as $$
declare board_id uuid;
declare project_id uuid;
declare task_id uuid;
declare created_by uuid;
declare permission text := 'manage';
declare has_access boolean;
declare actor_id uuid := axis_private.actor();
declare affected integer;
begin
  case object_type
    when 'tasks' then select board into board_id from public.tasks where id = object_id;
    when 'board_columns' then
      select board into board_id from public.board_columns where id = object_id;
    when 'labels' then select board into board_id from public.labels where id = object_id;
    when 'milestones' then select project into project_id from public.milestones where id = object_id;
    when 'project_links' then select project into project_id from public.project_links where id = object_id;
    when 'comments' then select task, author into task_id, created_by from public.comments where id = object_id;
    when 'task_links' then select task, author into task_id, created_by from public.task_links where id = object_id;
    when 'checks' then
      select task into task_id from public.checks where id = object_id;
      permission := 'work';
    when 'time_entries' then
      select task, person into task_id, created_by from public.time_entries where id = object_id;
      permission := 'work';
    when 'phones' then null;
    when 'projects' then
      select b.id into board_id from public.boards b where b.project = object_id;
      if not axis_private.is_board() then raise exception 'Access unavailable' using errcode = '42501'; end if;
    else raise exception 'Access unavailable' using errcode = '42501';
  end case;
  if object_type = 'phones' then
    has_access := axis_private.is_board();
  elsif task_id is not null then
    has_access := case when object_type = 'time_entries'
      then axis_private.task_scope(task_id,'work') and (created_by = actor_id or axis_private.is_board())
      else axis_private.task_scope(task_id, permission) or
        (created_by = actor_id and axis_private.task_scope(task_id,'work')) end;
  elsif project_id is not null then
    has_access := axis_private.project_scope(project_id,'manage');
  else
    perform axis_private.require_board(board_id, permission);
    has_access := true;
  end if;
  if not coalesce(has_access, false) then raise exception 'Access unavailable' using errcode = '42501'; end if;
  if object_type = 'board_columns' and (
    exists (select 1 from public.board_columns where id = object_id and semantic = 'done')
    or exists (select 1 from public.tasks where lane = object_id and deleted_at is null)
  ) then raise exception 'Keep the Done column and move cards out first' using errcode = '23514'; end if;
  execute format('update public.%I set deleted_at = now(), deleted_by = $1, purge_at = now() + interval ''30 days''
    where id = $2 and version = $3 and deleted_at is null', object_type)
    using actor_id, object_id, expected;
  get diagnostics affected = row_count;
  if affected = 0 then raise exception 'Record unavailable or changed' using errcode = '40001'; end if;
end;
$$;

create function public.trash_list() returns table (kind text, object_id uuid, removed timestamptz,
  removed_by uuid, expires timestamptz, version integer)
language plpgsql stable security definer set search_path = '' as $$
declare target text;
begin
  if not axis_private.is_board() then raise exception 'Access unavailable' using errcode = '42501'; end if;
  foreach target in array array['projects','board_columns','tasks','milestones','project_links','labels',
    'checks','comments','task_links','time_entries','phones'] loop
    return query execute format('select $1,id,deleted_at,deleted_by,purge_at,version from public.%I
      where deleted_at is not null and purge_at > now()', target) using target;
  end loop;
end;
$$;

create function public.restore_work(object_type text, object_id uuid, expected integer)
returns void language plpgsql security definer set search_path = '' as $$
declare task_row public.tasks;
declare ancestor uuid;
declare affected integer;
begin
  if not axis_private.is_board() then raise exception 'Access unavailable' using errcode = '42501'; end if;
  case object_type
    when 'projects' then
      if not exists (select 1 from public.projects where id = object_id and axis_private.is_eligible_member(lead))
        then raise exception 'Resolve project leadership first' using errcode = '23514'; end if;
    when 'tasks' then
      select * into task_row from public.tasks where id = object_id;
      perform axis_private.require_board(task_row.board,'manage');
      perform axis_private.destination(task_row.board, task_row.lane, null);
    when 'board_columns','labels' then
      execute format('select board from public.%I where id = $1', object_type) into ancestor using object_id;
      perform axis_private.require_board(ancestor,'manage');
    when 'milestones','project_links' then
      execute format('select project from public.%I where id = $1', object_type) into ancestor using object_id;
      if not axis_private.project_scope(ancestor,'manage') then
        raise exception 'Restore the project first' using errcode = '23514';
      end if;
    when 'checks','comments','task_links' then
      execute format('select task from public.%I where id = $1', object_type) into ancestor using object_id;
      if not axis_private.task_scope(ancestor,'manage') then
        raise exception 'Restore the task first' using errcode = '23514';
      end if;
    when 'time_entries' then
      if not exists (select 1 from public.time_entries t where t.id = object_id
          and axis_private.task_scope(t.task,'manage')) then
        raise exception 'Restore the task first' using errcode = '23514';
      end if;
      perform pg_advisory_xact_lock(hashtextextended((select person::text
        from public.time_entries where id = object_id), 751602));
      if 1440 < (select t.minutes + coalesce((select sum(x.minutes) from public.time_entries x
        where x.person = t.person and x.worked = t.worked and x.deleted_at is null),0)
        from public.time_entries t where t.id = object_id)
      then raise exception 'Time would exceed 24 hours for this date' using errcode = '23514'; end if;
    when 'phones' then
      if not exists (select 1 from public.phones h join public.people p on p.id = h.person
        where h.id = object_id and p.erased_at is null and p.deleted_at is null) then
        raise exception 'Person unavailable' using errcode = '23514';
      end if;
    else raise exception 'Object unavailable' using errcode = '42501';
  end case;
  execute format('update public.%I set deleted_at = null, deleted_by = null, purge_at = null
    where id = $1 and version = $2 and deleted_at is not null and purge_at > now()', object_type)
    using object_id, expected;
  get diagnostics affected = row_count;
  if affected = 0 then raise exception 'Record unavailable or changed' using errcode = '40001'; end if;
end;
$$;

create function public.export_my_data() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare subject uuid := axis_private.actor();
declare result jsonb;
begin
  if not axis_private.is_internal() or not axis_private.is_fresh() then
    raise exception 'Confirm a fresh sign-in to continue' using errcode = '42501';
  end if;
  select jsonb_build_object('profile', jsonb_build_object(
      'name', p.name, 'email', i.email, 'joined', p.joined, 'major', f.major,
      'graduation_year', f.grad_year, 'team', f.team, 'skills', f.skills,
      'sponsor_consent', f.sponsor_consent, 'consent_at', f.consent_at),
    'settings', (select jsonb_build_object('theme', s.theme, 'digest', s.digest)
      from public.preferences s where s.person = subject),
    'completion_credit', coalesce((select jsonb_agg(jsonb_build_object('completed', c.completed))
      from public.credits c where c.person = subject and c.undone is null), '[]'),
    'time', coalesce((select jsonb_agg(jsonb_build_object('date', t.worked, 'minutes', t.minutes))
      from public.time_entries t where t.person = subject and t.deleted_at is null
      and axis_private.task_scope(t.task,'read')), '[]'))
  into result from public.people p join public.identities i on i.person = p.id
    left join public.profiles f on f.person = p.id and f.deleted_at is null where p.id = subject;
  insert into public.audit (actor, action, object_type, object_id)
    values (subject, 'export', 'people', subject);
  return result;
end;
$$;

revoke all on all functions in schema axis_private from public, anon, authenticated;
grant execute on function axis_private.actor(), axis_private.has_role(text[]),
  axis_private.is_board(), axis_private.is_internal(), axis_private.is_member(),
  axis_private.project_scope(uuid,text), axis_private.board_scope(uuid,text),
  axis_private.task_scope(uuid,text), axis_private.comment_visible(uuid),
  axis_private.notification_visible(uuid,text,uuid), axis_private.realtime_board_topic() to authenticated;

revoke all on function public.bootstrap_axis(text,text), public.login_identity(text),
  public.bind_login_identity(uuid,uuid), public.issue_invite(text,text,text,text),
  public.change_role(uuid,text,text,boolean), public.retire_member(uuid,uuid),
  public.trash_work(text,uuid,integer), public.trash_list(),
  public.restore_work(text,uuid,integer), public.export_my_data() from public, anon, authenticated;
grant execute on function public.login_identity(text), public.bind_login_identity(uuid,uuid) to service_role;
grant execute on function public.issue_invite(text,text,text,text), public.change_role(uuid,text,text,boolean),
  public.retire_member(uuid,uuid), public.trash_work(text,uuid,integer), public.trash_list(),
  public.restore_work(text,uuid,integer), public.export_my_data() to authenticated;

commit;
