begin;

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  project uuid not null references public.projects,
  website_project text not null check (website_project ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 90),
  author uuid not null references public.people,
  byline text not null check (length(btrim(byline)) between 1 and 120),
  title text not null check (length(btrim(title)) between 1 and 180),
  summary text not null check (length(btrim(summary)) between 1 and 320),
  body text not null check (length(btrim(body)) between 1 and 40000 and body !~ '<[[:space:]/!?]*[a-zA-Z]'),
  dated date not null check (dated between '2000-01-01' and '2200-12-31'),
  revision integer not null default 1 check (revision > 0),
  state text not null default 'draft' check (state in
    ('draft','submitted','changes','approved','open','merged','live','failed')),
  submitted_hash text,
  approved_hash text,
  approver uuid references public.people,
  approved_at timestamptz,
  review_note text check (length(review_note) <= 3000)
);
create table public.publications (
  id uuid primary key default gen_random_uuid(),
  post uuid not null references public.posts,
  revision integer not null,
  digest text not null check (digest ~ '^[a-f0-9]{64}$'),
  branch text not null,
  pr public.axis_https,
  commit_sha text,
  state text not null default 'queued' check (state in ('queued','open','failed','closed','merged','live')),
  ci text check (ci in ('pending','success','failure')),
  deployment text check (deployment in ('pending','success','failure')),
  error_code text,
  attempts integer not null default 0,
  unique(post,revision)
);
create table public.pages (
  id uuid primary key default gen_random_uuid(),
  company uuid not null unique references public.companies,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 90),
  published_revision integer,
  revoked timestamptz
);
create table public.page_versions (
  id uuid primary key default gen_random_uuid(),
  page uuid not null references public.pages,
  revision integer not null check (revision > 0),
  heading text not null check (length(btrim(heading)) between 1 and 180),
  approved_by uuid not null references public.people,
  approved_at timestamptz not null default now(),
  unique(page,revision)
);
create table public.grants (
  id uuid primary key default gen_random_uuid(),
  page uuid not null references public.pages,
  contact uuid not null references public.contacts,
  granted_by uuid not null references public.people,
  expires timestamptz,
  revoked timestamptz
);
create table public.page_projects (
  id uuid primary key default gen_random_uuid(),
  revision uuid not null references public.page_versions,
  project uuid not null references public.projects,
  display_name text not null,
  done integer not null,
  total integer not null check (done between 0 and total),
  as_of timestamptz not null default now(),
  unique(revision,project)
);
create table public.page_entries (
  id uuid primary key default gen_random_uuid(),
  revision uuid not null references public.page_versions,
  post uuid not null references public.posts,
  title text not null,
  excerpt text not null check (length(excerpt) <= 320),
  position bigint not null,
  unique(revision,post)
);
create table public.page_people (
  id uuid primary key default gen_random_uuid(),
  revision uuid not null references public.page_versions,
  person uuid not null references public.people,
  contribution text not null check (length(btrim(contribution)) between 1 and 320),
  unique(revision,person)
);
create table public.image_subjects (
  id uuid primary key default gen_random_uuid(),
  image uuid not null references public.images,
  person uuid references public.people,
  evidence_ref text not null check (length(btrim(evidence_ref)) between 1 and 500),
  sponsor_ok boolean not null default false,
  public_ok boolean not null default false,
  withdrawn timestamptz
);
create table public.galleries (
  id uuid primary key default gen_random_uuid(),
  image uuid not null references public.images,
  event uuid references public.events,
  post uuid references public.posts,
  revision uuid references public.page_versions,
  position bigint not null default 0,
  check (num_nonnulls(event,post,revision) = 1)
);

do $$
declare target text;
begin
  foreach target in array array['posts','publications','pages','page_versions','grants','page_projects',
    'page_entries','page_people','image_subjects','galleries'] loop
    perform axis_private.prepare_table(('public.' || target)::regclass,
      target in ('posts','pages','page_projects','page_entries','page_people','image_subjects','galleries'));
    execute format('grant select on public.%I to authenticated',target);
    execute format('create trigger axis_audit after insert or update or delete on public.%I
      for each row execute function axis_private.log_change()',target);
  end loop;
end;
$$;
create unique index one_live_grant on public.grants(page,contact) where revoked is null;
create index grants_contact on public.grants(contact) where revoked is null;
create index gallery_post on public.galleries(post) where deleted_at is null;
create index gallery_version on public.galleries(revision) where deleted_at is null;
create index gallery_event on public.galleries(event) where deleted_at is null;
create index image_subject_idx on public.image_subjects(image);

create function axis_private.post_read(post_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.posts p where p.id = post_id and p.deleted_at is null
    and ((select axis_private.is_board()) or axis_private.project_scope(p.project,'lead')));
$$;
revoke all on function axis_private.post_read(uuid) from public, anon, authenticated;
grant execute on function axis_private.post_read(uuid) to authenticated;
create policy posts_read on public.posts for select to authenticated using (axis_private.post_read(id));
create policy publications_read on public.publications for select to authenticated using (axis_private.post_read(post));
create policy gallery_read on public.galleries for select to authenticated using (deleted_at is null
  and ((select axis_private.is_board()) or axis_private.post_read(post)));

do $$
declare target text;
begin
  foreach target in array array['pages','page_versions','grants','page_projects','page_entries','page_people','image_subjects'] loop
    execute format('create policy %I on public.%I for select to authenticated using (
      (select axis_private.is_board())%s)',target || '_read',target,
      case when target in ('page_versions','grants') then '' else ' and deleted_at is null' end);
  end loop;
end;
$$;

create function axis_private.image_shareable(image_id uuid, public_release boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.images i where i.id = image_id and i.state = 'ready'
    and i.deleted_at is null and i.purpose <> 'receipt' and btrim(coalesce(i.evidence_ref,'')) <> ''
    and case when public_release then i.public_consent else i.sponsor_consent end
    and not exists (select 1 from public.image_subjects s where s.image = i.id
      and (s.deleted_at is not null or s.withdrawn is not null or
        (case when public_release then not s.public_ok else not s.sponsor_ok end)
        or (s.person is not null and exists (select 1 from public.people p where p.id = s.person and p.erased_at is not null)))));
$$;

create function public.record_image_release(image_id uuid, sponsor_ok boolean, public_ok boolean, evidence text,
  subjects jsonb default '[]') returns void
language plpgsql security definer set search_path = '' as $$
declare subject jsonb;
begin
  if not axis_private.is_board() then raise exception 'Access unavailable' using errcode = '42501'; end if;
  if length(btrim(coalesce(evidence,''))) not between 1 and 500 or jsonb_array_length(subjects) > 100 then
    raise exception 'Record the reviewed release evidence' using errcode = '23514';
  end if;
  update public.images set sponsor_consent = sponsor_ok, public_consent = public_ok, evidence_ref = btrim(evidence)
    where id = image_id and purpose <> 'receipt' and state = 'ready' and deleted_at is null;
  if not found then raise exception 'Image unavailable' using errcode = '42501'; end if;
  for subject in select value from jsonb_array_elements(subjects) loop
    insert into public.image_subjects (image,person,evidence_ref,sponsor_ok,public_ok)
      values (image_id,(subject->>'person')::uuid,btrim(subject->>'evidence'),
        (subject->>'sponsor')::boolean,(subject->>'public')::boolean);
  end loop;
end;
$$;

create function public.withdraw_image_consent(subject_row uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.image_subjects set withdrawn = now() where id = subject_row and withdrawn is null
    and (person = axis_private.actor() or axis_private.is_board());
  if not found then raise exception 'Consent entry unavailable' using errcode = '42501'; end if;
end;
$$;

create function public.save_journal(post_id uuid, project_id uuid, details jsonb, expected integer default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare saved uuid;
begin
  if not axis_private.project_scope(project_id,'manage') then
    raise exception 'Access unavailable' using errcode = '42501';
  end if;
  if expected is null then
    insert into public.posts (id,project,website_project,slug,author,byline,title,summary,body,dated)
    values (post_id,project_id,details->>'website_project',details->>'slug',axis_private.actor(),
      btrim(details->>'byline'),btrim(details->>'title'),btrim(details->>'summary'),details->>'body',(details->>'date')::date)
    on conflict (id) do nothing returning id into saved;
    if saved is null and not exists (select 1 from public.posts p where p.id = post_id
      and p.project = project_id and p.author = axis_private.actor() and p.deleted_at is null) then
      raise exception 'Draft unavailable' using errcode = '42501'; end if;
  else
    update public.posts set website_project = details->>'website_project',slug = details->>'slug',
      byline = btrim(details->>'byline'),title = btrim(details->>'title'),summary = btrim(details->>'summary'),
      body = details->>'body',dated = (details->>'date')::date,revision = revision + 1,
      approved_hash = null, submitted_hash = null, approver = null, approved_at = null,state = 'draft'
    where id = post_id and project = project_id and state in ('draft','changes') and deleted_at is null
      and version = expected returning id into saved;
    if not found then raise exception 'Draft unavailable or changed' using errcode = '40001'; end if;
  end if;
  return post_id;
end;
$$;

create function axis_private.post_hash(post_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select encode(sha256(convert_to(jsonb_build_object('slug',p.slug,'project',p.website_project,'author',p.byline,
    'title',p.title,'summary',p.summary,'body',p.body,'date',p.dated,'revision',p.revision,'media',
    coalesce((select jsonb_agg(jsonb_build_array(i.id,i.digest,i.alt) order by g.position,g.id)
      from public.galleries g join public.images i on i.id = g.image
      where g.post = p.id and g.deleted_at is null and i.deleted_at is null and i.state = 'ready'),'[]'))::text,'UTF8')),'hex')
  from public.posts p where p.id = post_id and p.deleted_at is null;
$$;

create function public.review_journal(post_id uuid, action text, expected integer, note text default null,
  reviewed boolean default false) returns text language plpgsql security definer set search_path = '' as $$
declare entry public.posts;
declare digest text;
begin
  select * into entry from public.posts where id = post_id and deleted_at is null for update;
  if not found or not axis_private.project_scope(entry.project,'manage') then
    raise exception 'Journal entry unavailable' using errcode = '42501';
  end if;
  if entry.version <> expected then raise exception 'Journal revision changed' using errcode = '40001'; end if;
  digest := axis_private.post_hash(post_id);
  if action = 'submit' and entry.state in ('draft','changes') then
    update public.posts set state = 'submitted',submitted_hash = digest where id = post_id;
  elsif action = 'return' and entry.state in ('submitted','approved','failed') and axis_private.is_board()
    and length(btrim(coalesce(note,''))) > 0 then
    update public.posts set state = 'changes',review_note = btrim(note),approved_hash = null,
      approver = null,approved_at = null,revision = revision+1 where id = post_id;
  elsif action = 'approve' and entry.state = 'submitted' and axis_private.is_board() and reviewed
    and entry.submitted_hash = digest then
    if exists (select 1 from public.galleries g where g.post = post_id and g.deleted_at is null
      and not axis_private.image_shareable(g.image,true)) then
      raise exception 'Verify the release for each photo before approval' using errcode = '23514';
    end if;
    update public.posts set state = 'approved',approved_hash = digest,approver = axis_private.actor(),
      approved_at = now() where id = post_id;
    insert into public.publications (post,revision,digest,branch)
      values (post_id,entry.revision,digest,'axis/' || entry.slug || '-' || entry.revision);
  else
    raise exception 'Journal action unavailable' using errcode = '42501';
  end if;
  return digest;
end;
$$;

create function public.publication_payload(post_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id',q.id,'hash',q.digest,'branch',q.branch,'slug',p.slug,'project',p.website_project,
    'byline',p.byline,'title',p.title,'summary',p.summary,'body',p.body,'date',p.dated,'pr',q.pr,
    'media',coalesce((select jsonb_agg(jsonb_build_object('key',i.object_key,'bytes',i.bytes,
      'digest',i.digest,'alt',i.alt) order by g.position,g.id)
      from public.galleries g join public.images i on i.id = g.image where g.post = p.id
        and g.deleted_at is null and axis_private.image_shareable(i.id,true)),'[]'))
  from public.posts p join public.publications q on q.post = p.id and q.revision = p.revision
  where p.id = post_id and p.deleted_at is null and p.state in ('approved','failed','open','merged','live')
    and (select axis_private.is_board()) and p.approved_hash = q.digest
    and q.digest = axis_private.post_hash(p.id)
    and not exists (select 1 from public.galleries g where g.post = p.id and g.deleted_at is null
      and not axis_private.image_shareable(g.image,true));
$$;

create function public.record_publication(publication_id uuid, approved_digest text, stage text,
  pr_url text, commit_id text, result_ci text, deployed text, error_kind text) returns void
language plpgsql security definer set search_path = '' as $$
declare entry public.publications;
begin
  update public.publications q set state = stage,pr = coalesce(pr_url,q.pr),commit_sha = coalesce(commit_id,q.commit_sha),
    ci = result_ci,deployment = deployed,error_code = error_kind,attempts = q.attempts + 1
    where q.id = publication_id and q.digest = approved_digest returning * into entry;
  if not found then raise exception 'Publication unavailable' using errcode = '42501'; end if;
  update public.posts set state = case when stage in ('open','failed','merged','live') then stage else 'approved' end
    where id = entry.post and revision = entry.revision and approved_hash = approved_digest;
end;
$$;

create function axis_private.company_funds(company_id uuid, project_id uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.sources s join public.allocations a on a.source = s.id
    where s.company = company_id and a.project = project_id and s.deleted_at is null and a.deleted_at is null
      and s.kind = 'sponsor');
$$;

create function public.publish_sponsor_page(company_id uuid, page_slug text, heading_text text, project_ids uuid[],
  post_ids uuid[], people_cards jsonb, gallery_ids uuid[], reviewed boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare page_id uuid;
declare version_id uuid;
declare revision_number integer;
declare card jsonb;
begin
  if not axis_private.is_board() or not reviewed then
    raise exception 'Review the exact sponsor content before approving' using errcode = '42501';
  end if;
  perform 1 from public.companies where id = company_id and deleted_at is null for update;
  if not found then raise exception 'Company unavailable' using errcode = '42501'; end if;
  if cardinality(project_ids) > 30 or cardinality(post_ids) > 30 or jsonb_array_length(people_cards) > 30
    or cardinality(gallery_ids) > 30 or exists (select 1 from unnest(project_ids) pid
      where not axis_private.company_funds(company_id,pid) or not axis_private.project_scope(pid,'read'))
    or exists (select 1 from unnest(gallery_ids) image_id where not axis_private.image_shareable(image_id,false))
    or exists (select 1 from unnest(post_ids) pid where not exists (
      select 1 from public.posts p where p.id = pid and p.project = any(project_ids)
        and p.deleted_at is null and p.state = 'live'))
  then raise exception 'Select funded projects and approved content only' using errcode = '23514'; end if;
  insert into public.pages (company,slug) values (company_id,page_slug)
    on conflict (company) do update set slug = excluded.slug returning id into page_id;
  select coalesce(max(revision),0) + 1 into revision_number from public.page_versions where page = page_id;
  insert into public.page_versions (page,revision,heading,approved_by)
    values (page_id,revision_number,btrim(heading_text),axis_private.actor()) returning id into version_id;
  insert into public.page_projects (revision,project,display_name,done,total)
    select version_id,p.id,p.name,count(m.id) filter (where m.completed is not null),count(m.id)
    from public.projects p left join public.milestones m on m.project = p.id and m.deleted_at is null
    where p.id = any(project_ids) group by p.id;
  insert into public.page_entries (revision,post,title,excerpt,position)
    select version_id,p.id,p.title,p.summary,row_number() over (order by p.dated,p.id)
    from public.posts p where p.id = any(post_ids);
  for card in select value from jsonb_array_elements(people_cards) loop
    if not exists (select 1 from public.profiles f join public.people p on p.id = f.person
      where f.person = (card->>'person')::uuid and f.sponsor_consent and f.deleted_at is null
      and p.erased_at is null and p.deleted_at is null) then
      raise exception 'Review sharing consent for each selected person' using errcode = '23514';
    end if;
    insert into public.page_people (revision,person,contribution)
    values (version_id,(card->>'person')::uuid,btrim(card->>'contribution'));
  end loop;
  insert into public.galleries (revision,image,position)
    select version_id,image,position from unnest(gallery_ids) with ordinality as photos(image,position);
  update public.pages set published_revision = revision_number,revoked = null where id = page_id;
  return page_id;
end;
$$;

create function axis_private.sponsor_has_access(page_id uuid, person_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.grants g join public.pages p on p.id = g.page join public.contacts c on c.id = g.contact
    join public.identities i on i.id = c.identity join public.companies company on company.id = p.company
    where (page_id is null or p.id = page_id) and i.person = person_id and i.enabled and i.revoked_at is null
      and c.company = p.company and c.email = i.email and c.deleted_at is null and company.deleted_at is null
      and p.published_revision is not null and p.revoked is null and p.deleted_at is null
      and g.revoked is null and (g.expires is null or g.expires > now())
  );
$$;

create function public.grant_sponsor_page(page_id uuid, contact_id uuid, expires_on timestamptz)
returns uuid language plpgsql security definer set search_path = '' as $$
declare contact_row public.contacts;
declare identity_row public.identities;
declare subject uuid := axis_private.actor();
declare grant_id uuid;
begin
  perform axis_private.require_fresh_board();
  perform pg_advisory_xact_lock(751601);
  select c.* into contact_row from public.contacts c join public.pages p on p.company = c.company
    where c.id = contact_id and p.id = page_id and c.deleted_at is null and p.deleted_at is null
    and p.revoked is null and p.published_revision is not null for update of c;
  if not found then raise exception 'Select a company contact on this page' using errcode = '23514'; end if;
  if expires_on is not null and expires_on <= now() then raise exception 'Use a future grant expiry' using errcode = '23514'; end if;
  select * into identity_row from public.identities i where i.email = contact_row.email;
  if not found then
    perform axis_private.issue_identity(contact_row.email,contact_row.name,'Sponsor',null,subject);
    select * into identity_row from public.identities i where i.email = contact_row.email;
  elsif not exists (select 1 from public.people p where p.id = identity_row.person and p.kind = 'external'
    and p.status = 'Active' and p.deleted_at is null and p.erased_at is null) or not identity_row.enabled
  then raise exception 'Use a separate invited sponsor address' using errcode = '23514'; end if;
  update public.contacts set identity = identity_row.id where id = contact_id;
  insert into public.grants (page,contact,granted_by,expires) values (page_id,contact_id,subject,expires_on)
    on conflict (page,contact) where revoked is null do update set expires = excluded.expires returning id into grant_id;
  return grant_id;
end;
$$;

create function public.revoke_sponsor_grant(grant_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare identity_id uuid;
begin
  perform axis_private.require_fresh_board();
  update public.grants g set revoked = now() from public.contacts c
    where g.id = grant_id and c.id = g.contact and g.revoked is null returning c.identity into identity_id;
  if not found then raise exception 'Grant unavailable' using errcode = '42501'; end if;
  update public.devices d set revoked = now() from public.identities i
    where i.id = identity_id and d.person = i.person and d.revoked is null;
  update public.invites set revoked = now() where identity = identity_id and accepted is null and revoked is null;
end;
$$;

create function axis_private.sponsor_projection(page_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('heading',v.heading,'as_of',v.approved_at,
    'projects',coalesce((select jsonb_agg(jsonb_build_object('name',x.display_name,'done',x.done,'total',x.total)
      order by x.display_name) from public.page_projects x where x.revision = v.id and x.deleted_at is null),'[]'),
    'journal',coalesce((select jsonb_agg(jsonb_build_object('title',x.title,'excerpt',x.excerpt) order by x.position)
      from public.page_entries x join public.posts original on original.id = x.post
      where x.revision = v.id and x.deleted_at is null and original.deleted_at is null and original.state = 'live'),'[]'),
    'people',coalesce((select jsonb_agg(jsonb_build_object('name',p.name,'contribution',x.contribution) order by p.name)
      from public.page_people x join public.people p on p.id = x.person join public.profiles f on f.person = x.person
      where x.revision = v.id and x.deleted_at is null and p.deleted_at is null and p.erased_at is null
        and f.deleted_at is null and f.sponsor_consent),'[]'),
    'images',coalesce((select jsonb_agg(jsonb_build_object('asset',g.id,'alt',i.alt) order by g.position,g.id)
      from public.galleries g join public.images i on i.id = g.image
      where g.revision = v.id and g.deleted_at is null and axis_private.image_shareable(i.id,false)),'[]'))
  from public.pages page join public.page_versions v on v.page = page.id and v.revision = page.published_revision
  where page.id = page_id and page.deleted_at is null and page.revoked is null;
$$;

create function public.sponsor_page(page_slug text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare page_id uuid;
begin
  select p.id into page_id from public.pages p where p.slug = page_slug and p.deleted_at is null;
  if not found or not axis_private.sponsor_has_access(page_id,axis_private.actor()) then return null; end if;
  insert into public.audit (actor,action,object_type,object_id)
    values (axis_private.actor(),'view_shared_page','pages',page_id);
  return axis_private.sponsor_projection(page_id);
end;
$$;

create function public.sponsor_asset_allowed(asset_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.galleries g join public.page_versions v on v.id = g.revision
    join public.pages p on p.id = v.page and p.published_revision = v.revision
    where g.id = asset_id and g.deleted_at is null and axis_private.image_shareable(g.image,false)
      and ((select axis_private.is_board()) or axis_private.sponsor_has_access(p.id,axis_private.actor())));
$$;

create function public.sponsor_asset_object(asset_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('key',i.object_key,'bytes',i.bytes,'digest',i.digest)
  from public.galleries g join public.images i on i.id = g.image
  join public.page_versions v on v.id = g.revision join public.pages p on p.id = v.page
    and p.published_revision = v.revision and p.deleted_at is null and p.revoked is null
  where g.id = asset_id and g.deleted_at is null and axis_private.image_shareable(i.id,false);
$$;

create function public.contribution_summary(member_id uuid, from_day date, to_day date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if to_day < from_day or not (axis_private.is_board() or
    (axis_private.is_member() and member_id = axis_private.actor())) then
    raise exception 'Summary unavailable' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'tasks',(select count(distinct c.task) from public.credits c where c.person = member_id
      and c.undone is null and (c.completed at time zone 'Africa/Casablanca')::date between from_day and to_day),
    'minutes',(select sum(t.minutes) from public.time_entries t
      where t.person = member_id and t.deleted_at is null and t.worked between from_day and to_day),
    'events',(select count(distinct e.id) from public.credits c join public.tasks t on t.id = c.task
      join public.boards b on b.id = t.board join public.events e on e.id = b.event where c.person = member_id
      and c.undone is null and e.status = 'Done' and e.deleted_at is null
      and (e.starts at time zone 'Africa/Casablanca')::date between from_day and to_day),
    'projects',(select count(distinct m.project) from public.memberships m where m.person = member_id
      and m.start <= to_day and (m."end" is null or m."end" >= from_day)));
end;
$$;

create function public.sponsor_report_payload(company_id uuid, from_day date, to_day date, financial boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare page_id uuid;
declare company_name text;
declare shared jsonb;
begin
  if not axis_private.is_board() or to_day < from_day then raise exception 'Report unavailable' using errcode = '42501'; end if;
  select name into company_name from public.companies where id = company_id and deleted_at is null;
  if not found then raise exception 'Report unavailable' using errcode = '42501'; end if;
  select id into page_id from public.pages where company = company_id and revoked is null and deleted_at is null;
  shared := coalesce(axis_private.sponsor_projection(page_id),'{}');
  insert into public.audit (actor,action,object_type,object_id)
    values (axis_private.actor(),'generate_report','companies',company_id);
  if not financial then return shared; end if;
  return shared || jsonb_build_object('company',company_name,'from',from_day,'through',to_day,
    'funded',coalesce((select jsonb_agg(distinct jsonb_build_object('project',p.name,'source',s.label))
      from public.projects p join public.allocations a on a.project = p.id join public.sources s on s.id = a.source
      where s.company = company_id and s.deleted_at is null and a.deleted_at is null
        and a.starts <= to_day and a.ends >= from_day),'[]'),
    'expenses',coalesce((select jsonb_agg(jsonb_build_object('project',p.name,'spent',e.spent,
      'description',e.description,'amount',e.amount) order by e.spent,e.id)
      from public.expenses e join public.sources s on s.id = e.source join public.projects p on p.id = e.project
      where s.company = company_id and e.spent between from_day and to_day),'[]'),
    'total',(select coalesce(sum(e.amount),0) from public.expenses e join public.sources s on s.id = e.source
      where s.company = company_id and e.spent between from_day and to_day));
end;
$$;

create or replace function axis_private.can_attach_image(image_purpose text, parent_id uuid, write_access boolean)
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
    when 'journal' then exists (select 1 from public.posts p where p.id = parent_id
      and p.deleted_at is null and (case when write_access then p.state in ('draft','changes')
        and axis_private.project_scope(p.project,'manage') else axis_private.post_read(p.id) end))
    else false end;
$$;

create or replace function public.finish_axis_image(image_id uuid, staging_digest text, output_digest text,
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
  elsif entry.purpose = 'journal' then
    perform 1 from public.posts where id = entry.parent and state in ('draft','changes') and deleted_at is null for update;
    if not found then raise exception 'Draft no longer accepts photos' using errcode = '42501'; end if;
    insert into public.galleries (image,post) values (entry.id,entry.parent);
  elsif entry.purpose = 'event' then
    insert into public.galleries (image,event) values (entry.id,entry.parent);
  end if;
  return true;
end;
$$;

create or replace function public.login_identity(email_address text)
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
    and (p.kind = 'internal' or axis_private.sponsor_has_access(null,p.id))
    and p.status = 'Active' and p.deleted_at is null and p.erased_at is null
    and not exists (select 1 from public.suppressions s where s.identity = i.id and s.cleared is null)
    and exists (select 1 from public.roles r where r.person = p.id and r.start <= now()
      and r."end" is null and ((p.kind = 'external') = (r.role = 'Sponsor')));
$$;

revoke all on function axis_private.image_shareable(uuid,boolean),axis_private.company_funds(uuid,uuid),
  axis_private.post_hash(uuid),axis_private.sponsor_has_access(uuid,uuid),axis_private.sponsor_projection(uuid)
  from public, anon, authenticated;
revoke all on function public.record_publication(uuid,text,text,text,text,text,text,text),
  public.sponsor_asset_object(uuid) from public, anon, authenticated;
grant execute on function public.record_publication(uuid,text,text,text,text,text,text,text),
  public.sponsor_asset_object(uuid) to service_role;
do $$
declare target regprocedure;
begin
  foreach target in array array[
    'public.record_image_release(uuid,boolean,boolean,text,jsonb)'::regprocedure,
    'public.withdraw_image_consent(uuid)'::regprocedure,'public.save_journal(uuid,uuid,jsonb,integer)'::regprocedure,
    'public.review_journal(uuid,text,integer,text,boolean)'::regprocedure,'public.publication_payload(uuid)'::regprocedure,
    'public.publish_sponsor_page(uuid,text,text,uuid[],uuid[],jsonb,uuid[],boolean)'::regprocedure,
    'public.grant_sponsor_page(uuid,uuid,timestamptz)'::regprocedure,'public.revoke_sponsor_grant(uuid)'::regprocedure,
    'public.sponsor_page(text)'::regprocedure,'public.sponsor_asset_allowed(uuid)'::regprocedure,
    'public.contribution_summary(uuid,date,date)'::regprocedure,'public.sponsor_report_payload(uuid,date,date,boolean)'::regprocedure
  ] loop
    execute format('revoke all on function %s from public, anon',target);
    execute format('grant execute on function %s to authenticated',target);
  end loop;
end;
$$;

commit;
