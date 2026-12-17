
insert into auth.users (id,email)
select ('40000000-0000-4000-8000-00000000000' || right(person::text,1))::uuid,email
from public.identities;
update public.identities i set auth_id = u.id from auth.users u where i.email = u.email;
insert into auth.sessions (id,user_id)
select ('50000000-0000-4000-8000-00000000000' || right(id::text,1))::uuid,id from auth.users;
insert into auth.sessions (id,user_id,created_at)
  values ('50000000-0000-4000-8000-000000000010','40000000-0000-4000-8000-000000000003',
    now() - interval '720 hours');
insert into public.invites (identity,issuer,expires,accepted)
select id,'10000000-0000-4000-8000-000000000001',now() + interval '1 day',now()
from public.identities;
insert into public.devices (person,auth_session,issued,expires)
select i.person,s.id,s.created_at,s.created_at + interval '720 hours'
from auth.sessions s join public.identities i on i.auth_id = s.user_id;

create schema axis_test;
grant usage on schema axis_test to authenticated, anon;
create function axis_test.actor(number integer, method text default 'otp', session_number integer default null)
returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object(
    'sub','40000000-0000-4000-8000-' || lpad(number::text,12,'0'),
    'session_id','50000000-0000-4000-8000-' || lpad(coalesce(session_number,number)::text,12,'0'),
    'amr',jsonb_build_array(jsonb_build_object('method',method)),
    'user_metadata',jsonb_build_object('role','Board'))::text,true);
$$;
create function axis_test.ok(passed boolean, label text) returns void language plpgsql as $$
begin
  if passed is distinct from true then raise exception 'FAIL: %', label; end if;
end;
$$;
create function axis_test.denied(statement text, label text, expected text default '42501')
returns void language plpgsql as $$
begin
  begin
    execute statement;
  exception when others then
    if sqlstate = expected then return; end if;
    raise exception 'FAIL: % expected state %, got %: %', label, expected, sqlstate, sqlerrm;
  end;
  raise exception 'FAIL: % unexpectedly succeeded', label;
end;
$$;
