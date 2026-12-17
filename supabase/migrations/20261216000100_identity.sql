begin;

create schema axis_private;
revoke all on schema axis_private from public;
grant usage on schema axis_private to authenticated;
alter default privileges in schema axis_private revoke execute on functions from public;

create table public.people (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  status text not null default 'Active' check (status in ('Active', 'Alumni')),
  kind text not null default 'internal' check (kind in ('internal', 'external')),
  joined date not null default (now() at time zone 'Africa/Casablanca')::date,
  erased_at timestamptz
);

create table public.identities (
  id uuid primary key default gen_random_uuid(),
  person uuid not null unique references public.people,
  auth_id uuid unique,
  email text not null unique check (
    email = lower(btrim(email)) and length(email) <= 254
    and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
  ),
  enabled boolean not null default true,
  invited_at timestamptz not null default now(),
  revoked_at timestamptz
);

create table public.phones (
  id uuid primary key default gen_random_uuid(),
  person uuid not null unique references public.people,
  phone text not null check (length(phone) between 3 and 40)
);

create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  person uuid not null unique references public.people,
  major text check (length(major) <= 100),
  grad_year integer check (grad_year between 1980 and 2200),
  team text check (team in ('Mechanical', 'Electronics', 'Software', 'Design', 'Outreach')),
  skills text[] not null default '{}' check (cardinality(skills) <= 32),
  sponsor_consent boolean not null default false,
  consent_at timestamptz
);

create table public.roles (
  id uuid primary key default gen_random_uuid(),
  person uuid not null references public.people,
  role text not null check (role in ('Board', 'Member', 'Advisor', 'Sponsor')),
  office text check (office in ('President', 'VP', 'Treasurer', 'Secretary')),
  start timestamptz not null default now(),
  "end" timestamptz,
  check ((role = 'Board') = (office is not null)),
  check ("end" is null or "end" >= start)
);
create unique index roles_active_person on public.roles (person, role) where "end" is null;
create unique index roles_active_office on public.roles (office) where "end" is null;

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  identity uuid not null references public.identities,
  issuer uuid not null references public.people,
  expires timestamptz not null,
  accepted timestamptz,
  revoked timestamptz,
  delivery text not null default 'queued' check (delivery in ('queued', 'sent', 'failed'))
);
create unique index invites_pending on public.invites (identity) where accepted is null and revoked is null;

create table public.devices (
  id uuid primary key default gen_random_uuid(),
  person uuid not null references public.people,
  auth_session uuid not null unique,
  issued timestamptz not null,
  expires timestamptz not null,
  revoked timestamptz,
  check (expires = issued + interval '720 hours')
);
create index devices_person on public.devices (person);

create table public.preferences (
  id uuid primary key default gen_random_uuid(),
  person uuid not null unique references public.people,
  digest boolean not null default true,
  locale text not null default 'en' check (locale = 'en'),
  theme text not null default 'system' check (theme in ('light', 'dark', 'system'))
);

create table public.activity_days (
  id uuid primary key default gen_random_uuid(),
  person uuid not null references public.people,
  visited date not null,
  unique (person, visited)
);

create table public.audit (
  id uuid primary key default gen_random_uuid(),
  actor uuid references public.people,
  action text not null,
  object_type text not null,
  object_id uuid not null,
  summary jsonb not null default '{}'
);

create function axis_private.touch_row() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := statement_timestamp();
  new.version := old.version + 1;
  return new;
end;
$$;

create function axis_private.prepare_table(target regclass, trash boolean default false)
returns void language plpgsql set search_path = '' as $$
begin
  execute format(
    'alter table %s add column created_at timestamptz not null default now(),
     add column updated_at timestamptz not null default now(),
     add column version integer not null default 1 check (version > 0)', target);
  if trash then
    execute format(
      'alter table %s add column deleted_at timestamptz,
       add column deleted_by uuid references public.people, add column purge_at timestamptz,
       add check ((deleted_at is null and deleted_by is null and purge_at is null)
         or (deleted_at is not null and deleted_by is not null and purge_at > deleted_at))', target);
  end if;
  execute format('alter table %s enable row level security', target);
  execute format('revoke all on %s from public, anon, authenticated', target);
  execute format('create trigger axis_touch before update on %s
    for each row execute function axis_private.touch_row()', target);
end;
$$;

select axis_private.prepare_table('public.people', true);
select axis_private.prepare_table('public.identities');
select axis_private.prepare_table('public.phones', true);
select axis_private.prepare_table('public.profiles', true);
select axis_private.prepare_table('public.roles');
select axis_private.prepare_table('public.invites', true);
select axis_private.prepare_table('public.devices');
select axis_private.prepare_table('public.preferences');
select axis_private.prepare_table('public.activity_days');
select axis_private.prepare_table('public.audit');

create function axis_private.session_id() returns uuid
language sql stable set search_path = '' as $$
  select case when auth.jwt()->>'session_id' ~*
    '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then (auth.jwt()->>'session_id')::uuid end;
$$;

create function axis_private.session_identity()
returns table (person uuid, identity uuid, session uuid, issued timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.id, i.id, s.id, s.created_at
  from auth.sessions s
  join public.identities i on i.auth_id = s.user_id
  join public.people p on p.id = i.person
  where s.id = axis_private.session_id() and s.user_id = auth.uid()
    and s.created_at <= now() and s.created_at + interval '720 hours' > now()
    and i.enabled and i.revoked_at is null
    and p.status = 'Active' and p.deleted_at is null and p.erased_at is null
    and ((auth.jwt()->'amr') @> '[{"method":"otp"}]'::jsonb
      or (auth.jwt()->'amr') @> '[{"method":"magiclink"}]'::jsonb)
    and not ((auth.jwt()->'amr') @> '[{"method":"password"}]'::jsonb)
    and exists (select 1 from public.roles r where r.person = p.id
      and r.start <= now() and r."end" is null
      and ((p.kind = 'external') = (r.role = 'Sponsor')));
$$;

create function axis_private.actor() returns uuid
language sql stable security definer set search_path = '' as $$
  select s.person from axis_private.session_identity() s
  join public.devices d on d.auth_session = s.session and d.person = s.person
  where d.revoked is null and d.expires > now()
    and exists (select 1 from public.invites v where v.identity = s.identity
      and v.deleted_at is null and v.revoked is null and v.accepted is not null);
$$;

create function axis_private.has_role(roles text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.roles r
    join public.people p on p.id = r.person
    where r.person = axis_private.actor() and r.start <= now() and r."end" is null
      and r.role = any(roles) and ((p.kind = 'external') = (r.role = 'Sponsor'))
  );
$$;

create function axis_private.is_board() returns boolean
language sql stable set search_path = '' as $$
  select axis_private.has_role(array['Board']);
$$;

create function axis_private.is_internal() returns boolean
language sql stable set search_path = '' as $$
  select axis_private.has_role(array['Board','Member','Advisor']);
$$;

create function axis_private.is_member() returns boolean
language sql stable set search_path = '' as $$
  select axis_private.has_role(array['Board','Member']);
$$;

create function axis_private.is_fresh() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from axis_private.session_identity() s
    where s.issued > now() - interval '15 minutes' and s.person = axis_private.actor());
$$;

grant execute on function axis_private.actor(), axis_private.has_role(text[]),
  axis_private.is_board(), axis_private.is_internal(), axis_private.is_member()
  to authenticated;

create function axis_private.log_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (to_jsonb(old) - array['updated_at','version'])
      = (to_jsonb(new) - array['updated_at','version']) then
    return new;
  end if;
  if tg_op = 'DELETE' then
    insert into public.audit (actor, action, object_type, object_id)
    values (axis_private.actor(), 'delete', tg_table_name, old.id);
    return old;
  end if;
  insert into public.audit (actor, action, object_type, object_id)
  values (axis_private.actor(), case
    when tg_op = 'INSERT' then 'create'
    when (to_jsonb(old)->>'deleted_at') is null
      and (to_jsonb(new)->>'deleted_at') is not null then 'trash'
    when (to_jsonb(old)->>'deleted_at') is not null
      and (to_jsonb(new)->>'deleted_at') is null then 'restore'
    else 'update' end, tg_table_name, new.id);
  return new;
end;
$$;

do $$
declare target text;
begin
  foreach target in array array['people','identities','phones','profiles','roles','invites','devices']
  loop
    execute format('create trigger axis_audit after insert or update or delete on public.%I
      for each row execute function axis_private.log_change()', target);
  end loop;
end;
$$;

grant select on public.people, public.identities, public.phones, public.profiles,
  public.roles, public.invites, public.devices, public.preferences, public.activity_days,
  public.audit to authenticated;
grant update (digest, theme) on public.preferences to authenticated;
grant insert (person, phone), update (phone) on public.phones to authenticated;

create policy people_read on public.people for select to authenticated using (
  deleted_at is null and (
    ((select axis_private.is_internal()) and id = (select axis_private.actor()))
    or (select axis_private.is_board())
    or ((select axis_private.is_member()) and status = 'Active' and kind = 'internal')
  ));
create policy identities_read on public.identities for select to authenticated using (
  (select axis_private.is_board())
  or ((select axis_private.is_internal()) and person = (select axis_private.actor())));
create policy phones_read on public.phones for select to authenticated using (
  deleted_at is null and (select axis_private.is_board()));
create policy phones_create on public.phones for insert to authenticated with check (
  (select axis_private.is_board()));
create policy phones_edit on public.phones for update to authenticated
  using (deleted_at is null and (select axis_private.is_board()))
  with check (deleted_at is null and (select axis_private.is_board()));
create policy profiles_read on public.profiles for select to authenticated using (
  deleted_at is null and exists (select 1 from public.people p where p.id = profiles.person));
create policy roles_read on public.roles for select to authenticated using (
  (select axis_private.is_board())
  or ((select axis_private.is_internal()) and person = (select axis_private.actor())));
create policy invites_read on public.invites for select to authenticated using (
  deleted_at is null and (select axis_private.is_board()));
create policy devices_read on public.devices for select to authenticated using (
  (select axis_private.is_board())
  or ((select axis_private.is_internal()) and person = (select axis_private.actor())));
create policy preferences_read on public.preferences for select to authenticated using (
  (select axis_private.is_internal()) and person = (select axis_private.actor()));
create policy preferences_edit on public.preferences for update to authenticated
  using ((select axis_private.is_internal()) and person = (select axis_private.actor()))
  with check ((select axis_private.is_internal()) and person = (select axis_private.actor()));
create policy activity_read on public.activity_days for select to authenticated using (
  (select axis_private.is_internal()) and person = (select axis_private.actor()));
create policy audit_read on public.audit for select to authenticated using ((select axis_private.is_board()));

create function public.register_device() returns uuid
language plpgsql security definer set search_path = '' as $$
declare session_row record;
begin
  select * into session_row from axis_private.session_identity();
  if not found then raise exception 'Access unavailable' using errcode = '42501'; end if;
  perform 1 from public.identities where id = session_row.identity and enabled
    and revoked_at is null for update;
  if not found then raise exception 'Access unavailable' using errcode = '42501'; end if;

  if not exists (select 1 from public.invites v where v.identity = session_row.identity
      and v.accepted is not null and v.revoked is null and v.deleted_at is null) then
    update public.invites set accepted = now()
    where identity = session_row.identity and expires > now() and deleted_at is null
      and revoked is null and accepted is null
      and session_row.issued >= created_at and session_row.issued > now() - interval '15 minutes';
    if not found then raise exception 'Access unavailable' using errcode = '42501'; end if;
  end if;

  insert into public.devices (person, auth_session, issued, expires)
  values (session_row.person, session_row.session, session_row.issued,
    session_row.issued + interval '720 hours')
  on conflict (auth_session) do nothing;
  if axis_private.actor() is null then
    raise exception 'Access unavailable' using errcode = '42501';
  end if;
  return session_row.person;
end;
$$;

create function public.axis_context() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('person', axis_private.actor(), 'board', axis_private.is_board(),
    'member', axis_private.is_member(), 'internal', axis_private.is_internal(),
    'external', axis_private.has_role(array['Sponsor']), 'fresh', axis_private.is_fresh());
$$;

create function public.revoke_device(device_id uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.devices d set revoked = now() where d.revoked is null
    and (d.id = device_id or (device_id is null and d.auth_session = axis_private.session_id()))
    and (d.person = axis_private.actor() or (axis_private.is_board() and axis_private.is_fresh()));
  if not found then raise exception 'Device unavailable' using errcode = '42501'; end if;
end;
$$;

create function public.edit_profile(display_name text, academic_major text, graduation_year integer,
  skill_list text[], share_consent boolean, expected_version integer)
returns void language plpgsql security definer set search_path = '' as $$
declare subject uuid := axis_private.actor();
begin
  if not axis_private.is_internal() then
    raise exception 'Access unavailable' using errcode = '42501';
  end if;
  update public.profiles p set major = nullif(btrim(academic_major), ''),
    grad_year = graduation_year, skills = skill_list, sponsor_consent = share_consent,
    consent_at = case when share_consent is distinct from p.sponsor_consent then now() else p.consent_at end
  where p.person = subject and p.deleted_at is null and p.version = expected_version;
  if not found then raise exception 'Profile changed. Refresh and retry.' using errcode = '40001'; end if;
  update public.people set name = btrim(display_name) where id = subject;
end;
$$;

create function public.record_work_view() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not axis_private.is_member() then return; end if;
  insert into public.activity_days (person, visited)
  values (axis_private.actor(), (now() at time zone 'Africa/Casablanca')::date)
  on conflict (person, visited) do nothing;
end;
$$;

create function public.activity_summary(week_start date) returns table (visited bigint, eligible bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not axis_private.is_board() then raise exception 'Access unavailable' using errcode = '42501'; end if;
  return query
  select count(*) filter (where exists (select 1 from public.activity_days d where d.person = p.id
      and d.visited >= week_start and d.visited < week_start + 7)), count(*)
  from public.people p join public.identities i on i.person = p.id
  where p.status = 'Active' and p.kind = 'internal' and p.deleted_at is null
    and i.enabled and i.revoked_at is null
    and (i.invited_at at time zone 'Africa/Casablanca')::date <= week_start
    and exists (select 1 from public.roles r where r.person = p.id and r.start <= now()
      and r."end" is null and r.role in ('Member', 'Board'));
end;
$$;

revoke all on function public.register_device(), public.axis_context(), public.revoke_device(uuid),
  public.edit_profile(text,text,integer,text[],boolean,integer),
  public.record_work_view(), public.activity_summary(date) from public, anon;
grant execute on function public.register_device(), public.axis_context(), public.revoke_device(uuid),
  public.edit_profile(text,text,integer,text[],boolean,integer),
  public.record_work_view(), public.activity_summary(date) to authenticated;

commit;
