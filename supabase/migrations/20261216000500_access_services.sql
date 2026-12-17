begin;

create table axis_private.request_counts (
  subject text not null,
  bucket timestamptz not null,
  hits integer not null check (hits > 0),
  primary key (subject,bucket)
);
revoke all on axis_private.request_counts from public, authenticated, anon;

create function public.limit_axis_request(pseudonym text, max_attempts integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare hits_now integer;
declare window_start timestamptz := date_trunc('hour', now());
begin
  if pseudonym !~ '^[a-f0-9]{64}$' or max_attempts not between 1 and 100 then return false; end if;
  insert into axis_private.request_counts (subject,bucket,hits) values (pseudonym,window_start,1)
    on conflict (subject,bucket) do update set hits = axis_private.request_counts.hits + 1
    returning hits into hits_now;
  return hits_now <= max_attempts;
end;
$$;

create function public.set_invite_delivery(invite_id uuid, delivered boolean) returns void
language sql security definer set search_path = '' as $$
  update public.invites set delivery = case when delivered then 'sent' else 'failed' end
  where id = invite_id and deleted_at is null and revoked is null;
$$;

revoke select on public.profiles from authenticated;
grant select (id,person,major,grad_year,team,skills,version) on public.profiles to authenticated;

create function public.self_profile() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('major', f.major, 'grad_year', f.grad_year, 'skills', f.skills,
    'sponsor_consent', f.sponsor_consent, 'version', f.version)
  from public.profiles f where f.person = (select axis_private.actor())
    and (select axis_private.is_internal()) and f.deleted_at is null;
$$;

create function public.project_people(project_id uuid) returns table (id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name from public.memberships m join public.people p on p.id = m.person
  where m.project = project_id and m."end" is null and p.deleted_at is null
    and axis_private.project_scope(project_id,'read')
  order by p.name, p.id;
$$;

create function public.prune_axis_metadata() returns void
language sql security definer set search_path = '' as $$
  delete from axis_private.request_counts where bucket < now() - interval '24 hours';
  delete from public.webhook_events where created_at < now() - interval '30 days';
  delete from public.outbox where state in ('sent','failed','suppressed')
    and updated_at < now() - interval '30 days';
  delete from public.activity_days where visited < (now() at time zone 'Africa/Casablanca')::date - 30;
  delete from public.audit where created_at < now() - interval '12 months' and action <> 'bootstrap';
$$;

revoke all on function public.limit_axis_request(text,integer), public.set_invite_delivery(uuid,boolean),
  public.self_profile(), public.project_people(uuid), public.prune_axis_metadata()
  from public, anon, authenticated;
grant execute on function public.limit_axis_request(text,integer), public.set_invite_delivery(uuid,boolean),
  public.prune_axis_metadata() to service_role;
grant execute on function public.self_profile(), public.project_people(uuid) to authenticated;

commit;
