begin;

create function axis_private.can_attach_image(image_purpose text, parent_id uuid, write_access boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select case image_purpose
    when 'project' then axis_private.project_scope(parent_id,case when write_access then 'manage' else 'read' end)
    when 'event' then (select axis_private.is_board()) and exists (
      select 1 from public.events where id = parent_id and deleted_at is null)
    when 'inventory' then (case when write_access then (select axis_private.is_board())
      else (select axis_private.is_member()) end) and exists (
      select 1 from public.items where id = parent_id and deleted_at is null)
    when 'receipt' then (select axis_private.is_board()) and exists (
      select 1 from public.requests r where r.id = parent_id and r.deleted_at is null
        and (not write_access or r.state = 'approved'))
    else false end;
$$;

create function public.reserve_axis_image(image_purpose text, parent_id uuid, mime_type text, file_size integer,
  checksum text, alt_text text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare subject uuid := axis_private.actor();
declare image_id uuid := gen_random_uuid();
declare staged_key text := 'staging/' || image_id;
begin
  if not axis_private.can_attach_image(image_purpose,parent_id,true) then
    raise exception 'Upload unavailable' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(subject::text,751609));
  if (select count(*) from public.images i where i.uploader = subject and i.created_at > now()-interval '1 hour') >= 20
    then raise exception 'Try another upload later' using errcode = '23514'; end if;
  insert into public.images (id,purpose,parent,object_key,mime,bytes,digest,alt,uploader)
  values (image_id,image_purpose,parent_id,staged_key,mime_type,file_size,checksum,btrim(alt_text),subject);
  return jsonb_build_object('id',image_id,'key',staged_key);
end;
$$;

create function public.axis_image_access(image_id uuid, pending boolean default false)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id',i.id,'key',i.object_key,'mime',i.mime,'bytes',i.bytes,
    'purpose',i.purpose,'alt',i.alt,'digest',i.digest)
  from public.images i where i.id = image_id and i.deleted_at is null
    and (case when pending then i.state = 'pending' and i.uploader = axis_private.actor()
        and i.created_at > now()-interval '15 minutes' else i.state = 'ready' end)
    and axis_private.can_attach_image(i.purpose,i.parent,pending);
$$;

create function public.finish_axis_image(image_id uuid, staging_digest text, output_digest text,
  output_size integer, pixel_width integer, pixel_height integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare entry public.images;
begin
  update public.images set object_key = 'media/' || image_id || '/' || output_digest || '.webp',
    mime = 'image/webp', digest = output_digest, bytes = output_size, width = pixel_width,
    height = pixel_height, state = 'ready'
  where id = image_id and state = 'pending' and digest = staging_digest and deleted_at is null
    and created_at > now()-interval '15 minutes'
  returning * into entry;
  if not found then return false; end if;
  if entry.purpose = 'project' then
    update public.projects set cover = entry.id where id = entry.parent and deleted_at is null and archived_at is null;
  elsif entry.purpose = 'inventory' then
    update public.items set photo = entry.id where id = entry.parent and deleted_at is null;
  end if;
  return true;
end;
$$;

create function axis_private.stock_threshold_notice() returns trigger
language plpgsql set search_path = '' as $$
declare item_row public.items;
declare available_units bigint;
declare prior bigint;
declare officer uuid;
begin
  select * into item_row from public.items where id = new.item and deleted_at is null;
  select available into available_units from axis_private.stock(new.item);
  if tg_table_name = 'stock_moves' then prior := available_units - new.delta;
  else prior := available_units + new.units;
  end if;
  if prior > item_row.threshold and available_units <= item_row.threshold then
    for officer in select distinct person from public.roles where role = 'Board' and "end" is null loop
      perform axis_private.notify(officer,'stock_low','item',new.item,'stock-low:' || new.id,false);
    end loop;
  end if;
  return new;
end;
$$;

create function axis_private.purchase_notice() returns trigger
language plpgsql set search_path = '' as $$
declare officer uuid;
begin
  if tg_op = 'INSERT' then
    for officer in select distinct person from public.roles where role = 'Board' and "end" is null loop
      perform axis_private.notify(officer,'purchase_requested','request',new.id,'request:' || new.id,false);
    end loop;
  elsif new.state is distinct from old.state and new.state in ('approved','rejected') then
    perform axis_private.notify(new.requester,'purchase_' || new.state,'request',new.id,'decision:' || new.id,true);
  end if;
  return new;
end;
$$;

create trigger stock_threshold after insert on public.stock_moves
  for each row execute function axis_private.stock_threshold_notice();
create trigger loan_threshold after insert on public.loans
  for each row execute function axis_private.stock_threshold_notice();
create trigger purchase_notice after insert or update of state on public.requests
  for each row execute function axis_private.purchase_notice();

create function axis_private.loan_digest() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.job <> 'digest' then return new; end if;
  insert into public.inbox (recipient,kind,target_type,target_id,event_key)
  select l.borrower,'loan_due','loan',l.id,'loan-due:' || new.local_date || ':' || l.id
    from public.loans l where l.returned is null and (l.due at time zone 'Africa/Casablanca')::date <= new.local_date+2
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
create trigger loan_digest after insert on public.job_runs for each row execute function axis_private.loan_digest();

revoke all on function axis_private.can_attach_image(text,uuid,boolean),axis_private.stock_threshold_notice(),
  axis_private.purchase_notice(),axis_private.loan_digest() from public, anon, authenticated;
revoke all on function public.reserve_axis_image(text,uuid,text,integer,text,text),
  public.axis_image_access(uuid,boolean),public.finish_axis_image(uuid,text,text,integer,integer,integer)
  from public, anon, authenticated;
grant execute on function public.reserve_axis_image(text,uuid,text,integer,text,text),public.axis_image_access(uuid,boolean)
  to authenticated;
grant execute on function public.finish_axis_image(uuid,text,text,integer,integer,integer) to service_role;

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

create or replace function axis_private.mail_allowed(item public.outbox) returns boolean
language sql stable set search_path = '' as $$
  select axis_private.notification_visible(item.recipient, item.target_type, item.target_id)
    and not exists (select 1 from public.identities i join public.suppressions s on s.identity = i.id
      where i.person = item.recipient and s.cleared is null)
    and case item.kind
      when 'digest' then exists (select 1 from public.preferences p where p.person = item.recipient and p.digest)
        and exists (select 1 from public.inbox i where i.recipient = item.recipient and i.deleted_at is null
          and i.kind in ('overdue','due_soon','follow_up','loan_due','loan_overdue')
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
      when 'purchase_approved' then exists (select 1 from public.requests r
        where r.id = item.target_id and r.requester = item.recipient and r.state in ('approved','purchased'))
      when 'purchase_rejected' then exists (select 1 from public.requests r
        where r.id = item.target_id and r.requester = item.recipient and r.state = 'rejected')
      else false end;
$$;

commit;
