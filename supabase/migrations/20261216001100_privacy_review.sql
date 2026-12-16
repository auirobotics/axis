begin;

create table public.privacy_cases (
  id uuid primary key default gen_random_uuid(),
  person uuid not null references public.people,
  kind text not null check (kind in ('export','erase')),
  requested timestamptz not null default now(),
  verified timestamptz,
  completed timestamptz,
  reviewer uuid references public.people,
  evidence text check (length(evidence) <= 150),
  check ((verified is null) = (reviewer is null))
);
select axis_private.prepare_table('public.privacy_cases');
create unique index privacy_open_case on public.privacy_cases(person,kind) where completed is null;
grant select on public.privacy_cases to authenticated;
create policy privacy_case_read on public.privacy_cases for select to authenticated using ((select axis_private.is_board()));

create trigger axis_audit after insert or update on public.privacy_cases
  for each row execute function axis_private.log_change();

create function public.request_privacy_review(requested_kind text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare matched uuid;
declare subject uuid := axis_private.actor();
begin
  if not axis_private.is_internal() then raise exception 'Access unavailable' using errcode = '42501'; end if;
  insert into public.privacy_cases (person,kind) values (subject,requested_kind)
    on conflict (person,kind) where completed is null do nothing returning id into matched;
  if matched is null then select id into matched from public.privacy_cases
    where person = subject and kind = requested_kind and completed is null; end if;
  return matched;
end;
$$;

create function public.my_privacy_reviews() returns table (kind text,requested timestamptz,verified timestamptz,completed timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.kind,c.requested,c.verified,c.completed from public.privacy_cases c
  where (select axis_private.is_internal()) and c.person = (select axis_private.actor())
  order by c.requested desc;
$$;

create function public.verify_privacy_review(case_id uuid, verification_ref text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform axis_private.require_fresh_board();
  if length(btrim(coalesce(verification_ref,''))) not between 1 and 150 then
    raise exception 'Record an opaque verification reference' using errcode = '23514';
  end if;
  update public.privacy_cases set verified = now(), reviewer = axis_private.actor(), evidence = btrim(verification_ref)
    where id = case_id and verified is null and completed is null;
  if not found then raise exception 'Privacy case unavailable' using errcode = '42501'; end if;
end;
$$;

revoke select on public.decisions from authenticated;
grant select (id,meeting,body,version) on public.decisions to authenticated;
create function public.meeting_decisions(meeting_id uuid)
returns table (id uuid,body text,action_task uuid)
language sql stable security definer set search_path = '' as $$
  select d.id,d.body,case when axis_private.task_scope(d.action_task,'read') then d.action_task end
  from public.decisions d where d.meeting = meeting_id and d.deleted_at is null
    and axis_private.meeting_read(meeting_id) order by d.created_at,d.id;
$$;

revoke all on function public.request_privacy_review(text),public.my_privacy_reviews(),
  public.verify_privacy_review(uuid,text),public.meeting_decisions(uuid) from public, anon;
grant execute on function public.request_privacy_review(text),public.my_privacy_reviews(),
  public.verify_privacy_review(uuid,text),public.meeting_decisions(uuid) to authenticated;

commit;
