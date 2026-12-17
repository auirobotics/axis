begin;

create table public.inbox (
  id uuid primary key default gen_random_uuid(),
  recipient uuid not null references public.people,
  kind text not null,
  target_type text not null,
  target_id uuid not null,
  event_key text not null,
  read_at timestamptz,
  unique (recipient, event_key)
);

create table public.outbox (
  id uuid primary key default gen_random_uuid(),
  recipient uuid not null references public.people,
  event_key text not null,
  kind text not null,
  target_type text not null,
  target_id uuid not null,
  due timestamptz not null default now(),
  state text not null default 'queued' check (state in ('queued','sending','sent','failed','suppressed')),
  attempts integer not null default 0 check (attempts >= 0),
  provider_id text unique,
  error_code text,
  unique (recipient, event_key)
);

create table public.suppressions (
  id uuid primary key default gen_random_uuid(),
  identity uuid not null unique references public.identities,
  reason text not null check (reason in ('bounce','complaint')),
  since timestamptz not null default now(),
  cleared timestamptz
);

create table public.webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider_event text not null unique
);

create table public.job_runs (
  id uuid primary key default gen_random_uuid(),
  job text not null,
  local_date date not null,
  status text not null check (status in ('succeeded','failed')),
  unique (job, local_date)
);

select axis_private.prepare_table('public.inbox', true);
select axis_private.prepare_table('public.outbox');
select axis_private.prepare_table('public.suppressions');
select axis_private.prepare_table('public.webhook_events');
select axis_private.prepare_table('public.job_runs');

create index inbox_recipient on public.inbox (recipient, created_at desc) where deleted_at is null;
create index outbox_delivery_due on public.outbox (due, id) where state in ('queued','failed');

create function axis_private.recipient_has_role(subject uuid, roles text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.people p join public.identities i on i.person = p.id
    join public.roles r on r.person = p.id
    where p.id = subject and p.kind = 'internal' and p.status = 'Active'
      and p.erased_at is null and p.deleted_at is null and i.enabled and i.revoked_at is null
      and r.role = any(roles) and r.start <= now() and r."end" is null
  );
$$;

create function axis_private.notification_visible(subject uuid, object_type text, object_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select axis_private.recipient_has_role(subject, array['Board','Member','Advisor'])
    and case object_type
      when 'task' then exists (
        select 1 from public.tasks t join public.boards b on b.id = t.board
        left join public.projects p on p.id = b.project
        where t.id = object_id and t.deleted_at is null and b.deleted_at is null
          and case b.kind
            when 'project' then p.deleted_at is null
            else axis_private.recipient_has_role(subject, array['Board'])
          end)
      when 'digest' then object_id = subject
      when 'health' then axis_private.recipient_has_role(subject, array['Board'])
      else false end;
$$;

grant execute on function axis_private.notification_visible(uuid,text,uuid) to authenticated;
grant select on public.inbox, public.suppressions, public.job_runs to authenticated;

create policy inbox_read on public.inbox for select to authenticated using (
  deleted_at is null and recipient = (select axis_private.actor())
  and axis_private.notification_visible(recipient, target_type, target_id));
create policy suppressions_read on public.suppressions for select to authenticated
  using ((select axis_private.is_board()));
create policy job_runs_read on public.job_runs for select to authenticated
  using ((select axis_private.is_board()));

create function axis_private.notify(subject uuid, message_kind text, object_type text, object_id uuid,
  dedupe_key text, email_now boolean)
returns void language plpgsql set search_path = '' as $$
begin
  if not axis_private.notification_visible(subject, object_type, object_id) then return; end if;
  insert into public.inbox (recipient, kind, target_type, target_id, event_key)
  values (subject, message_kind, object_type, object_id, dedupe_key)
  on conflict (recipient, event_key) do nothing;
  if email_now then
    insert into public.outbox (recipient, event_key, kind, target_type, target_id)
    values (subject, dedupe_key, message_kind, object_type, object_id)
    on conflict (recipient, event_key) do nothing;
  end if;
end;
$$;

create function axis_private.assignment_notice() returns trigger language plpgsql set search_path = '' as $$
begin
  perform axis_private.notify(new.person, 'assignment', 'task', new.task, 'assignment:' || new.id, true);
  return new;
end;
$$;
create trigger assignment_notice after insert on public.assignments
  for each row execute function axis_private.assignment_notice();

create function axis_private.mention_notice() returns trigger language plpgsql set search_path = '' as $$
declare task_id uuid;
begin
  select task into task_id from public.comments where id = new.comment;
  perform axis_private.notify(new.person, 'mention', 'task', task_id, 'mention:' || new.id, true);
  return new;
end;
$$;
create trigger mention_notice after insert on public.mentions
  for each row execute function axis_private.mention_notice();

create function public.edit_inbox(entry_id uuid, change text) returns void
language plpgsql security definer set search_path = '' as $$
declare subject uuid := axis_private.actor();
begin
  if change is null or change not in ('read','unread','dismiss') then
    raise exception 'Unknown inbox action' using errcode = '23514';
  end if;
  update public.inbox i set read_at = case change
      when 'read' then coalesce(i.read_at, now()) when 'unread' then null else i.read_at end,
    deleted_at = case when change = 'dismiss' then now() end,
    deleted_by = case when change = 'dismiss' then subject end,
    purge_at = case when change = 'dismiss' then now() + interval '30 days' end
  where i.id = entry_id and i.recipient = subject and i.deleted_at is null
    and axis_private.notification_visible(subject, i.target_type, i.target_id);
  if not found then raise exception 'Item unavailable' using errcode = '42501'; end if;
end;
$$;

create function public.queue_daily_digest() returns integer
language plpgsql security definer set search_path = '' as $$
declare local_now timestamp := now() at time zone 'Africa/Casablanca';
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

create function axis_private.mail_allowed(item public.outbox) returns boolean
language sql stable set search_path = '' as $$
  select axis_private.notification_visible(item.recipient, item.target_type, item.target_id)
    and not exists (select 1 from public.identities i join public.suppressions s on s.identity = i.id
      where i.person = item.recipient and s.cleared is null)
    and case item.kind
      when 'digest' then exists (select 1 from public.preferences p where p.person = item.recipient and p.digest)
        and exists (select 1 from public.tasks t join public.assignments a on a.task = t.id
          join public.boards b on b.id = t.board left join public.projects p on p.id = b.project
          where a.person = item.recipient and a.deleted_at is null and t.completed is null
          and t.due <= (now() at time zone 'Africa/Casablanca')::date + 2 and p.archived_at is null
          and axis_private.notification_visible(item.recipient, 'task', t.id))
      when 'assignment' then exists (select 1 from public.assignments a where a.task = item.target_id
        and a.person = item.recipient and a.deleted_at is null and 'assignment:' || a.id = item.event_key)
      when 'mention' then exists (select 1 from public.mentions m join public.comments c on c.id = m.comment
        where c.task = item.target_id and m.person = item.recipient and m.deleted_at is null
          and c.deleted_at is null and 'mention:' || m.id = item.event_key)
      else false end;
$$;

create function public.claim_mail(batch_size integer default 10)
returns table (id uuid, email text, kind text, target_id uuid, attempts integer)
language plpgsql security definer set search_path = '' as $$
begin
  update public.outbox q set state = 'suppressed', error_code = 'access_or_preference'
    where q.state in ('queued','failed') and not axis_private.mail_allowed(q);
  update public.outbox q set state = 'failed', error_code = 'delivery_uncertain'
    where q.state = 'sending' and q.updated_at < now() - interval '5 minutes';

  return query
  with eligible as (
    select q.id from public.outbox q where q.state in ('queued','failed') and q.due <= now()
      and q.attempts < 5 and (q.error_code is null or q.error_code = 'transient')
    order by q.due,q.id limit greatest(1, least(batch_size,25)) for update skip locked
  ), claimed as (
    update public.outbox q set state = 'sending', attempts = q.attempts + 1
    from eligible e where e.id = q.id returning q.*
  )
  select c.id, i.email, c.kind, c.target_id, c.attempts from claimed c
    join public.identities i on i.person = c.recipient;
end;
$$;

create function public.confirm_mail(delivery_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.outbox q where q.id = delivery_id and q.state = 'sending'
    and axis_private.mail_allowed(q));
$$;

create function public.finish_mail(delivery_id uuid, delivery_state text, delivery_error text, provider text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if delivery_state not in ('sent','failed','suppressed') or (delivery_state = 'sent' and provider is null)
    then raise exception 'Invalid delivery state' using errcode = '23514'; end if;
  update public.outbox q set state = delivery_state, error_code = delivery_error, provider_id = provider,
    due = case when delivery_error = 'transient' then now() + make_interval(mins => 1 << q.attempts) else q.due end
    where q.id = delivery_id and q.state = 'sending';
end;
$$;

create function public.record_mail_webhook(event_id text, provider text, address text, category text)
returns void language plpgsql security definer set search_path = '' as $$
declare identity_id uuid;
begin
  if category not in ('bounce','complaint') then return; end if;
  insert into public.webhook_events (provider_event) values (event_id) on conflict do nothing;
  if not found then return; end if;
  select i.id into identity_id from public.identities i where i.email = lower(btrim(address));
  if identity_id is null then return; end if;
  insert into public.suppressions (identity, reason) values (identity_id, category)
  on conflict (identity) do update set reason = excluded.reason, since = now(), cleared = null;
  update public.outbox q set state = 'failed', error_code = category
    where q.provider_id = provider and q.state = 'sent';
end;
$$;

create function public.axis_health() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare local_day date := (now() at time zone 'Africa/Casablanca')::date;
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

create function public.record_axis_backup() returns void
language sql security definer set search_path = '' as $$
  insert into public.job_runs (job, local_date, status)
  values ('backup',(now() at time zone 'Africa/Casablanca')::date,'succeeded')
  on conflict (job, local_date) do update set status = 'succeeded';
$$;

create function axis_private.realtime_board_topic() returns uuid
language sql stable set search_path = '' as $$
  select case when realtime.topic() ~ '^axis:board:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    then split_part(realtime.topic(), ':', 3)::uuid end;
$$;
grant execute on function axis_private.realtime_board_topic() to authenticated;

create policy axis_read_invalidation on realtime.messages for select to authenticated using (
  extension = 'broadcast' and (
    axis_private.board_scope(axis_private.realtime_board_topic(), 'read')
    or realtime.topic() = 'axis:person:' || (select axis_private.actor())::text
  ));

create function axis_private.broadcast_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare board_id uuid;
declare subject uuid;
declare changed jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
  case tg_table_name
    when 'boards' then board_id := (changed->>'id')::uuid;
    when 'projects' then select id into board_id from public.boards where project = (changed->>'id')::uuid;
    when 'people' then subject := (changed->>'id')::uuid;
    when 'roles','devices' then subject := (changed->>'person')::uuid;
    when 'inbox' then subject := (changed->>'recipient')::uuid;
    when 'assignments' then subject := (changed->>'person')::uuid;
    else board_id := (changed->>'board')::uuid;
  end case;
  if board_id is null and changed ? 'task' then
    select board into board_id from public.tasks where id = (changed->>'task')::uuid;
  end if;
  if board_id is not null then
    perform realtime.send('{}'::jsonb, 'refresh', 'axis:board:' || board_id, true);
  end if;
  if subject is not null then
    perform realtime.send('{}'::jsonb, 'refresh', 'axis:person:' || subject, true);
  end if;
  return null;
end;
$$;

do $$
declare target text;
begin
  foreach target in array array['boards','board_columns','tasks','assignments','checks',
    'comments','labels','task_labels','projects','people','roles','devices','inbox'] loop
    execute format('create trigger axis_refresh after insert or update or delete on public.%I
      for each row execute function axis_private.broadcast_change()', target);
  end loop;
end;
$$;

revoke all on function public.edit_inbox(uuid,text), public.axis_health(),
  public.queue_daily_digest(), public.claim_mail(integer), public.confirm_mail(uuid),
  public.finish_mail(uuid,text,text,text), public.record_mail_webhook(text,text,text,text),
  public.record_axis_backup() from public, anon, authenticated;
grant execute on function public.edit_inbox(uuid,text), public.axis_health() to authenticated;
grant execute on function public.axis_health(), public.queue_daily_digest(), public.claim_mail(integer),
  public.confirm_mail(uuid), public.finish_mail(uuid,text,text,text),
  public.record_mail_webhook(text,text,text,text), public.record_axis_backup() to service_role;

commit;
