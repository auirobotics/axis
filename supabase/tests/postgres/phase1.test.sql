begin;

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

set local role anon;
do $$
declare relation text;
begin
  foreach relation in array array['people','identities','phones','profiles','roles','invites','devices',
    'preferences','activity_days','audit','projects','memberships','milestones','project_links',
    'boards','board_columns','tasks','assignments','labels','task_labels','checks','comments',
    'mentions','task_links','time_entries','credits','inbox','outbox','suppressions','job_runs'] loop
    perform axis_test.denied(format('select * from public.%I',relation),'anonymous: ' || relation);
  end loop;
end;
$$;
select axis_test.denied('select public.register_device()','anonymous device');
reset role;
set local role authenticated;

select axis_test.actor(1);
select axis_test.ok((select count(*) = 8 from public.identities),'Board sees identities');
select axis_test.ok((select count(*) = 1 from public.phones),'Board sees phones');
select axis_test.ok((select count(*) = 8 from public.invites),'Board sees invites');
select axis_test.ok((select count(*) = 9 from public.devices),'Board sees devices');
select axis_test.ok((select count(*) = 3 from public.boards),'Board sees Club and project boards');
select axis_test.ok((select count(*) > 0 from public.audit),'Board sees audit');
select axis_test.ok((select count(*) = 5 from public.board_columns where board =
  (select id from public.boards where kind = 'club')),'Club has five columns');
select axis_test.denied('select * from public.outbox','Board has no raw outbox');
select axis_test.denied('delete from public.audit','Board cannot erase audit');
select axis_test.denied('update public.roles set office = ''Secretary''','Board cannot rewrite roles directly');
select axis_test.denied('select public.bootstrap_axis(''x@example.invalid'',''sample'')','bootstrap custodian only');

select public.issue_invite(' New.Test@Example.Invalid ','Sample New','Member') as first_invite \gset
select public.issue_invite('new.test@example.invalid','Other Name','Member') as same_invite \gset
select axis_test.ok(:'first_invite' = :'same_invite','same identity and invite regardless of email casing');
select axis_test.ok((select count(*) = 1 from public.identities where email = 'new.test@example.invalid'),
  'one normalized identity');

select axis_test.actor(2);
select axis_test.ok((select count(*) = 1 from public.identities),'lead can see only own email');
select axis_test.ok((select count(*) = 0 from public.phones),'lead cannot see phones');
with changed as (update public.projects set name = 'Lead edit' where slug = 'atlas-pulse' returning id)
  select axis_test.ok((select count(*) = 1 from changed),'lead can edit led project');
with changed as (update public.projects set name = 'Wrong lead' where slug = 'quadruped-rescue-robot' returning id)
  select axis_test.ok((select count(*) = 0 from changed),'lead cannot edit another project');
select axis_test.denied($q$insert into public.milestones (project,title,due)
  values ('20000000-0000-4000-8000-000000000002','Wrong lead','2027-01-01')$q$,'cross-project milestone');
insert into public.milestones (project,title,due)
  values ('20000000-0000-4000-8000-000000000001','Lead milestone','2027-01-01');
insert into public.project_links (project,kind,title,href) values
  ('20000000-0000-4000-8000-000000000001','GitHub','Project repository','https://github.com/example/example');
select axis_test.denied($q$insert into public.project_links (project,kind,title,href) values
  ('20000000-0000-4000-8000-000000000001','other','Secret','https://example.invalid/?token=secret')$q$,
  'secret URL', '23514');
insert into public.labels (board,name)
  select id,'Urgent review' from public.boards where project = '20000000-0000-4000-8000-000000000001';
select axis_test.denied($q$select public.issue_invite('no@example.invalid','Denied','Member')$q$,'lead cannot invite');
select axis_test.denied($q$select public.set_project_member(
  '20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002',false)$q$,
  'cannot remove current lead','23514');
select id as atlas_board from public.boards where project = '20000000-0000-4000-8000-000000000001' \gset
select id as review from public.board_columns where board = :'atlas_board' and semantic = 'review' \gset
select id as done from public.board_columns where board = :'atlas_board' and semantic = 'done' \gset
select id as todo from public.board_columns where board = :'atlas_board' and semantic = 'todo' \gset
select public.save_column(:'atlas_board',id,'Peer review',4096,1,version)
  from public.board_columns where id = :'review';
select set_config('axis_test.board', :'atlas_board', true),
  set_config('axis_test.review', :'review', true), set_config('axis_test.todo', :'todo', true);

select axis_test.actor(3);
select axis_test.ok((select count(*) = 1 from public.identities),'member see own email only');
select axis_test.ok((select count(*) = 0 from public.phones),'member cannot see own or others phone');
select axis_test.ok((select count(*) = 0 from public.invites),'member cannot see invite rows');
select axis_test.ok((select count(*) = 0 from public.audit),'member cannot see audit');
select axis_test.ok((select count(*) = 2 from public.tasks),'member sees projects but never Club');
select axis_test.ok((select count(*) = 1 from public.my_tasks),'own project assignment in My tasks');
select axis_test.ok((select count(*) = 1 from public.inbox),'initial assignment visible in own inbox');
select public.edit_inbox(id,'read') from public.inbox;
select axis_test.ok((select count(*) = 1 from public.inbox where read_at is not null),'member marks own read');
select public.edit_inbox(id,'unread') from public.inbox;
select axis_test.ok((select count(*) = 1 from public.inbox where read_at is null),'member marks own unread');
select public.edit_profile('Sample Member Edited','Engineering',2027,array['Electronics'],true,version)
  from public.profiles where person = '10000000-0000-4000-8000-000000000003';
select axis_test.ok((public.self_profile()->>'sponsor_consent')::boolean,'member can grant own consent');
select axis_test.denied('select sponsor_consent from public.profiles','directory cannot expose consent directly');
select axis_test.denied('update public.profiles set sponsor_consent = true','no direct profile rewrite');
update public.preferences set digest = false;
select axis_test.ok((select count(*) = 1 from public.preferences where not digest),'own preference editable');
select public.record_work_view();
select public.record_work_view();
select axis_test.ok((select count(*) = 1 from public.activity_days),'activity unique per day');
select axis_test.ok((public.export_my_data()->'profile'->>'email') = 'sample-3@example.invalid','own export');
select public.save_task(:'atlas_board',null,:'todo','Second card','Details',null,
  'High',false,null,null) as second_card \gset
select set_config('axis_test.second_card', :'second_card', true);
select public.move_task('30000000-0000-4000-8000-000000000001',:'review',null,version)
  from public.tasks where id = '30000000-0000-4000-8000-000000000001';
select axis_test.denied(format('select public.move_task(%L,%L,null,1)', :'second_card', :'review'),
  'WIP limit prevents move','23514');
select axis_test.ok((select lane = :'todo' from public.tasks where id = :'second_card'),
  'failed move leaves original lane');
select public.move_task('30000000-0000-4000-8000-000000000001',:'review',null,version)
  from public.tasks where id = '30000000-0000-4000-8000-000000000001';
select axis_test.denied(format($q$select public.save_task(%L,null,%L,'  ','',null,'Low',
  false,null,null)$q$,:'atlas_board',:'todo'),'blank title','23514');
select axis_test.denied(format($q$select public.save_task(%L,null,%L,'Blocked','',null,'Low',
  true,null,null)$q$,:'atlas_board',:'todo'),'blocked without reason','23514');
select axis_test.denied('update public.tasks set position = 0','direct move bypass denied');
select axis_test.denied(format('select public.trash_work(%L,%L,1)','tasks',:'second_card'),
  'member cannot trash team card');
select public.toggle_check(task,id,true,version) from public.checks;
select axis_test.ok((select checked from public.checks),'team member toggles checklist');
select public.set_task_label(:'second_card',id,true)
  from public.labels where board = :'atlas_board' and name = 'Outreach';
select axis_test.denied(format('select public.set_task_label(%L,%L,true)', :'second_card', (
  select l.id from public.labels l join public.boards b on b.id = l.board
    where b.project = '20000000-0000-4000-8000-000000000002' and l.name = 'Outreach'
)), 'cross-board label denied');
select public.save_comment(:'second_card',null,'Check wiring',array['10000000-0000-4000-8000-000000000002']::uuid[])
  as created_comment \gset
select public.save_comment(:'second_card',:'created_comment','Check wiring again',
  array['10000000-0000-4000-8000-000000000002']::uuid[],version)
  from public.comments where id = :'created_comment';
select axis_test.ok((select count(*) = 1 from public.mentions),'one normalized mention');
select axis_test.denied(format($q$select public.save_comment(%L,null,'Unsafe mention',
  array['10000000-0000-4000-8000-000000000004']::uuid[])$q$,:'second_card'),'ineligible mention','23514');
select public.save_time_entry(:'second_card',null,'2026-12-16',1440);
select axis_test.denied(format($q$select public.save_time_entry(%L,null,'2026-12-16',1)$q$,:'second_card'),
  'daily time cap','23514');
select public.move_task('30000000-0000-4000-8000-000000000001',:'done',null,version)
  from public.tasks where id = '30000000-0000-4000-8000-000000000001';
select axis_test.ok((select count(*) = 0 from public.my_tasks),'completion removes My task');
select axis_test.ok((select count(*) = 1 from public.credits where undone is null),'completion snapshots credit');
select public.move_task('30000000-0000-4000-8000-000000000001',:'todo',null,version)
  from public.tasks where id = '30000000-0000-4000-8000-000000000001';
select axis_test.ok((select count(*) = 1 from public.my_tasks),'reopen restores My task');
select axis_test.ok((select count(*) = 1 from public.credits where undone is not null),'reopen reverses credit');

select axis_test.actor(4);
select axis_test.ok((select count(*) = 3 from public.tasks),'nonparticipant sees project cards');
select axis_test.denied(format('select public.move_task(%L,%L,null,1)', :'second_card', :'review'),
  'nonparticipant cannot move');
select axis_test.ok((select count(*) = 0 from public.inbox),'nonparticipant cannot read another inbox');
select axis_test.ok((select count(*) = 0 from public.time_entries),'nonparticipant cannot read private time');

select axis_test.actor(5);
select axis_test.ok((select count(*) = 2 from public.projects),'advisor project read');
select axis_test.ok((select count(*) = 3 from public.tasks),'advisor project card read');
select axis_test.ok((select count(*) = 0 from public.people where id <>
  '10000000-0000-4000-8000-000000000005'),'advisor cannot browse directory');
select axis_test.denied(format('select public.toggle_check(%L,%L,false,1)',(
  select task from public.checks limit 1),(select id from public.checks limit 1)),'advisor cannot toggle checks');
select axis_test.denied(format('select public.move_task(%L,%L,null,1)', :'second_card', :'review'),
  'advisor cannot move');
update public.preferences set theme = 'dark';
select axis_test.ok((select theme = 'dark' from public.preferences),'advisor personal settings');

do $$
declare role_case integer;
declare relation text;
declare visible_count bigint;
begin
  foreach role_case in array array[6,7] loop
    perform axis_test.actor(role_case);
    foreach relation in array array['people','identities','phones','profiles','roles','invites','devices',
      'preferences','activity_days','audit','projects','memberships','milestones','project_links',
      'boards','board_columns','tasks','assignments','labels','task_labels','checks','comments',
      'mentions','task_links','time_entries','credits','inbox','suppressions','job_runs','my_tasks']
    loop
      execute format('select count(%s) from public.%I',
        case when relation = 'profiles' then 'id' else '*' end, relation) into visible_count;
      perform axis_test.ok(visible_count = 0, format('role %s cannot read %s',role_case,relation));
    end loop;
    perform axis_test.denied(
      format('select public.move_task(%L,%L,null,1)', current_setting('axis_test.second_card'),
        current_setting('axis_test.review')), 'excluded role cannot move');
  end loop;
end;
$$;

select axis_test.actor(3,'password');
select axis_test.ok((select count(*) = 0 from public.tasks),'password session denied');
select axis_test.denied('select public.register_device()','password device cannot register');
select axis_test.actor(3,'otp',10);
select axis_test.ok((select count(*) = 0 from public.tasks),'expired device cannot read with refreshed JWT');
select axis_test.denied('select public.register_device()','expired device cannot extend deadline');
select axis_test.actor(2);
select axis_test.ok((select count(*) = 1 from public.inbox where kind = 'mention'),'mention delivered once');
select public.trash_work('tasks',id,version) from public.tasks where id = :'second_card';
select axis_test.ok((select count(*) = 0 from public.inbox where kind = 'mention'),'trash removes stale previews');

select axis_test.actor(8);
select axis_test.ok((select count(*) = 8 from public.devices where revoked is null and expires > now()),
  'Treasurer has same privacy permissions as President');
select public.restore_work(kind,object_id,version) from public.trash_list()
  where kind = 'tasks' and object_id = :'second_card';
select axis_test.ok((select count(*) = 1 from public.tasks where id = :'second_card'),'Board restores eligible task');

select axis_test.actor(1);
select public.change_role('10000000-0000-4000-8000-000000000008','Board',null,false);
select axis_test.denied($q$select public.change_role(
  '10000000-0000-4000-8000-000000000001','Board',null,false)$q$,'last officer retained','23514');
select axis_test.actor(8);
select axis_test.ok((select count(*) = 0 from public.boards),'old JWT loses access after role removal');

rollback;
