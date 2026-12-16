begin;

create function public.import_axis_companies(digest text, rows jsonb, commit_import boolean,
  merge_matches boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare row_data jsonb;
declare outcomes jsonb := '[]';
declare matches uuid[];
declare selected uuid;
declare source_id uuid;
declare company_name text;
declare contact_name text;
declare address text;
declare currency text;
declare issue text;
declare valid_rows integer := 0;
declare invalid_rows integer := 0;
declare candidates integer := 0;
declare line integer := 1;
begin
  if not axis_private.is_board() then raise exception 'Access unavailable' using errcode = '42501'; end if;
  if digest !~ '^[a-f0-9]{64}$' or jsonb_typeof(rows) <> 'array' or jsonb_array_length(rows) not between 1 and 500 then
    raise exception 'Provide a file of 1 to 500 companies' using errcode = '23514';
  end if;
  if commit_import then
    perform pg_advisory_xact_lock(751607);
    lock table public.companies, public.contacts in share row exclusive mode;
  end if;
  select id into source_id from public.imports where file_hash = digest and committed is not null;
  if found then return jsonb_build_object('already_imported',true,'id',source_id); end if;

  for row_data in select value from jsonb_array_elements(rows) loop
    line := line + 1;
    company_name := btrim(coalesce(row_data->>'company',''));
    contact_name := btrim(coalesce(row_data->>'name',''));
    address := lower(btrim(coalesce(row_data->>'email','')));
    currency := upper(btrim(coalesce(row_data->>'currency','MAD')));
    issue := null;
    if length(company_name) not between 1 and 180
      or length(btrim(coalesce(row_data->>'sector',''))) > 140
      or length(contact_name) > 140 or length(address) > 254
      or (address <> '' and (contact_name = '' or address !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'))
      or currency not in ('','MAD')
      or exists (select 1 from jsonb_each_text(row_data) p where p.value ~ '^[[:space:]]*[=+@-]')
      or exists (select 1 from jsonb_array_elements(rows) v
        where lower(btrim(v->>'company')) = lower(company_name) group by lower(btrim(v->>'company')) having count(*) > 1)
      or (address <> '' and exists (select 1 from jsonb_array_elements(rows) v
        where lower(btrim(v->>'email')) = address group by lower(btrim(v->>'email')) having count(*) > 1))
    then issue := 'Check company, contact, currency, duplicate rows and spreadsheet formulas'; end if;
    select array_agg(distinct c.id) into matches
      from public.companies c left join public.contacts p on p.company = c.id and p.deleted_at is null
      where c.deleted_at is null and (lower(btrim(c.name)) = lower(company_name) or p.email = address);
    if cardinality(matches) > 1 then issue := 'Ambiguous company or contact match'; end if;
    if issue is not null then invalid_rows := invalid_rows + 1; else valid_rows := valid_rows + 1; end if;
    if issue is null and cardinality(matches) = 1 then candidates := candidates + 1; end if;
    outcomes := outcomes || jsonb_build_array(jsonb_build_object(
      'row',line,'company',company_name,'error',issue,'match',case when cardinality(matches) = 1 then matches[1] end));
  end loop;

  if not commit_import or invalid_rows > 0 or (candidates > 0 and not merge_matches) then
    return jsonb_build_object('rows',outcomes,'valid',valid_rows,'rejected',invalid_rows,
      'requires_merge',candidates > 0,'committed',false);
  end if;

  insert into public.imports (file_hash,actor,valid,rejected,committed)
    values (digest,axis_private.actor(),valid_rows,invalid_rows,now()) returning id into source_id;
  for line in 0..jsonb_array_length(rows) - 1 loop
    row_data := rows->line;
    selected := (outcomes->line->>'match')::uuid;
    if selected is null then
      insert into public.companies (name,sector,owner,import_id)
      values (btrim(row_data->>'company'),nullif(btrim(row_data->>'sector'),''),
        axis_private.actor(),source_id) returning id into selected;
    else
      update public.companies set sector = coalesce(sector,nullif(btrim(row_data->>'sector'),''))
        where id = selected;
    end if;
    address := lower(btrim(coalesce(row_data->>'email','')));
    if address <> '' then
      insert into public.contacts (company,name,email)
      values (selected,btrim(row_data->>'name'),address) on conflict (company,email) where deleted_at is null do nothing;
    end if;
  end loop;
  return jsonb_build_object('rows',outcomes,'valid',valid_rows,'rejected',invalid_rows,'committed',true,'id',source_id);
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
          and c.stage not in ('Signed','Declined') and c.follow_up <= (now() at time zone 'Africa/Casablanca')::date)
      when 'application' then axis_private.recipient_has_role(subject,array['Board']) and exists (
        select 1 from public.applications a where a.id = object_id and a.stage not in ('Accepted','Rejected'))
      when 'digest' then object_id = subject
      when 'health' then axis_private.recipient_has_role(subject,array['Board'])
      else false end;
$$;

create function axis_private.application_notice() returns trigger
language plpgsql set search_path = '' as $$
declare officer uuid;
begin
  for officer in select distinct person from public.roles where role = 'Board' and "end" is null loop
    perform axis_private.notify(officer,'new_application','application',new.id,'application:' || new.id,false);
  end loop;
  return new;
end;
$$;
create trigger application_notice after insert on public.applications
  for each row execute function axis_private.application_notice();

create function axis_private.operation_digest() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.job <> 'digest' then return new; end if;
  insert into public.inbox (recipient,kind,target_type,target_id,event_key)
  select distinct r.person,'follow_up','company',c.id,'company-due:' || new.local_date || ':' || c.id
  from public.companies c cross join public.roles r
  where r.role = 'Board' and r."end" is null
    and axis_private.notification_visible(r.person,'company',c.id)
  on conflict (recipient,event_key) do nothing;
  insert into public.outbox (recipient,event_key,kind,target_type,target_id)
  select distinct i.recipient,'digest:' || new.local_date,'digest','digest',i.recipient
  from public.inbox i join public.preferences p on p.person = i.recipient and p.digest
  where i.event_key like 'company-due:' || new.local_date || ':%' and i.deleted_at is null
  on conflict (recipient,event_key) do nothing;
  return new;
end;
$$;
create trigger operation_digest after insert on public.job_runs
  for each row execute function axis_private.operation_digest();

create or replace function axis_private.mail_allowed(item public.outbox) returns boolean
language sql stable set search_path = '' as $$
  select axis_private.notification_visible(item.recipient, item.target_type, item.target_id)
    and not exists (select 1 from public.identities i join public.suppressions s on s.identity = i.id
      where i.person = item.recipient and s.cleared is null)
    and case item.kind
      when 'digest' then exists (select 1 from public.preferences p where p.person = item.recipient and p.digest)
        and exists (select 1 from public.inbox i where i.recipient = item.recipient and i.deleted_at is null
          and i.kind in ('overdue','due_soon','follow_up')
          and i.created_at >= date_trunc('day', now(), 'Africa/Casablanca')
          and axis_private.notification_visible(i.recipient,i.target_type,i.target_id)
          and (i.target_type <> 'task' or exists (select 1 from public.tasks t join public.assignments a
            on a.task = t.id where t.id = i.target_id and t.completed is null and a.deleted_at is null
            and a.person = i.recipient)))
      when 'assignment' then exists (select 1 from public.assignments a where a.task = item.target_id
        and a.person = item.recipient and a.deleted_at is null and 'assignment:' || a.id = item.event_key)
      when 'mention' then exists (select 1 from public.mentions m join public.comments c on c.id = m.comment
        where c.task = item.target_id and m.person = item.recipient and m.deleted_at is null
          and c.deleted_at is null and 'mention:' || m.id = item.event_key)
      else false end;
$$;

create or replace function public.prune_axis_metadata() returns void
language sql security definer set search_path = '' as $$
  delete from axis_private.request_counts where bucket < now() - interval '24 hours';
  delete from public.webhook_events where created_at < now() - interval '30 days';
  delete from public.outbox where state in ('sent','failed','suppressed')
    and updated_at < now() - interval '30 days';
  delete from public.activity_days where visited < (now() at time zone 'Africa/Casablanca')::date - 30;
  delete from public.audit where created_at < now() - interval '12 months' and action <> 'bootstrap';
  delete from public.applications where (stage = 'Rejected' and decided_at < now() - interval '90 days')
    or (stage = 'Accepted' and decided_at < now() - interval '30 days');
$$;

revoke all on function axis_private.application_notice(), axis_private.operation_digest() from public, anon, authenticated;
revoke all on function public.import_axis_companies(text,jsonb,boolean,boolean) from public, anon;
grant execute on function public.import_axis_companies(text,jsonb,boolean,boolean) to authenticated;

commit;
