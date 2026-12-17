-- Synthetic local fixtures. Never load into an empty production database.
begin;
insert into public.people (id, name, status, kind) values
  ('10000000-0000-4000-8000-000000000001','Sample President','Active','internal'),
  ('10000000-0000-4000-8000-000000000002','Sample Lead','Active','internal'),
  ('10000000-0000-4000-8000-000000000003','Sample Member','Active','internal'),
  ('10000000-0000-4000-8000-000000000004','Sample Observer','Active','internal'),
  ('10000000-0000-4000-8000-000000000005','Sample Advisor','Active','internal'),
  ('10000000-0000-4000-8000-000000000006','Sample Sponsor','Active','external'),
  ('10000000-0000-4000-8000-000000000007','Sample Alumnus','Alumni','internal'),
  ('10000000-0000-4000-8000-000000000008','Sample Treasurer','Active','internal');
insert into public.identities (person, email)
  select id, 'sample-' || right(id::text,1) || '@example.invalid' from public.people;
insert into public.roles (person, role, office) values
  ('10000000-0000-4000-8000-000000000001','Board','President'),
  ('10000000-0000-4000-8000-000000000002','Member',null),
  ('10000000-0000-4000-8000-000000000003','Member',null),
  ('10000000-0000-4000-8000-000000000004','Member',null),
  ('10000000-0000-4000-8000-000000000005','Advisor',null),
  ('10000000-0000-4000-8000-000000000006','Sponsor',null),
  ('10000000-0000-4000-8000-000000000007','Member',null),
  ('10000000-0000-4000-8000-000000000008','Board','Treasurer'),
  ('10000000-0000-4000-8000-000000000008','Member',null);
insert into public.profiles (person, major, team)
  select id, 'Engineering', case when name in ('Sample Lead','Sample Member') then 'Software' end
  from public.people where kind = 'internal';
insert into public.preferences (person) select id from public.people where kind = 'internal';
insert into public.phones (person, phone)
  values ('10000000-0000-4000-8000-000000000003','000-000-000');
insert into public.projects (id, name, slug, status, lead, description) values
  ('20000000-0000-4000-8000-000000000001','Atlas Pulse','atlas-pulse','Active',
   '10000000-0000-4000-8000-000000000002','Synthetic test project for club workflows.'),
  ('20000000-0000-4000-8000-000000000002','Quadruped Rescue Robot','quadruped-rescue-robot','Upcoming',
   '10000000-0000-4000-8000-000000000008','Synthetic second project for permission tests.');
insert into public.memberships (project, person)
  values ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000003');
insert into public.milestones (project, title, due)
  values ('20000000-0000-4000-8000-000000000001','Bench review','2027-02-01');
insert into public.project_links (project, kind, title, href)
  values ('20000000-0000-4000-8000-000000000001','other','Reference','https://example.invalid/resource');
insert into public.tasks (id, board, lane, position, title, creator)
  select ('30000000-0000-4000-8000-00000000000' || (case b.kind when 'club' then '3'
    else right(b.project::text,1) end))::uuid, b.id, c.id, 1024,
    case b.kind when 'club' then 'Private planning' else 'Test fixture' end,
    '10000000-0000-4000-8000-000000000001'
  from public.boards b join public.board_columns c on c.board = b.id and c.semantic = 'backlog';
insert into public.assignments (task, person, assigned_by)
  values ('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000003',
    '10000000-0000-4000-8000-000000000001');
insert into public.checks (task,body) values ('30000000-0000-4000-8000-000000000001','Verify the fixture');
insert into public.comments (task,author,body)
  values ('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','Review the notes');
insert into public.task_links (task,author,title,href)
  values ('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002',
    'Synthetic fixture','https://example.invalid/fixture');
commit;
