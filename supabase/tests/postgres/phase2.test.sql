begin;
\ir actors.sql
set local role authenticated;
select axis_test.actor(1);
select public.save_event('60000000-0000-4000-8000-000000000001',
  '{"title":"Test training","starts":"2027-01-02T13:00:00Z","ends":"2027-01-02T15:00:00Z","room":"Lab",
    "organiser":"10000000-0000-4000-8000-000000000001","audience":"Members","expected":20,
    "budget":50000,"status":"Planning"}',null);
select public.save_event('60000000-0000-4000-8000-000000000001',
  '{"title":"Test training","starts":"2027-01-02T13:00:00Z","ends":"2027-01-02T15:00:00Z","room":"Lab",
    "organiser":"10000000-0000-4000-8000-000000000001","audience":"Members","expected":20,
    "budget":50000,"status":"Planning"}',null);
select axis_test.ok((select count(*) = 10 from public.tasks t join public.boards b on b.id = t.board
  where b.event = '60000000-0000-4000-8000-000000000001'), 'event retry creates one set of template cards');
select public.save_event('60000000-0000-4000-8000-000000000001',
  '{"title":"Test training","starts":"2027-01-02T14:00:00Z","ends":"2027-01-02T16:00:00Z","room":"Lab",
    "organiser":"10000000-0000-4000-8000-000000000001","audience":"Members","expected":20,
    "budget":50000,"status":"Approved"}',1);
select axis_test.ok((select sequence = 1 and not cancelled from public.event_calendar()),
  'same event identity and higher calendar sequence');
select public.set_assignment(t.id,'10000000-0000-4000-8000-000000000003',true)
  from public.tasks t join public.boards b on b.id = t.board
  where b.event is not null and t.title = 'Book the room';
select t.id as helper_card, t.version as helper_version from public.tasks t join public.boards b on b.id = t.board
  where b.event is not null and t.title = 'Book the room' \gset
select public.save_meeting(null,'{"held":"2027-01-02T14:00:00Z","agenda":"Agenda",
    "minutes":"Private minutes", "board_only":true}',array['10000000-0000-4000-8000-000000000003']::uuid[])
  as private_meeting \gset
select public.save_meeting(null,'{"held":"2027-01-02T14:00:00Z","agenda":"Session",
    "minutes":"Shared minutes", "board_only":false}',array['10000000-0000-4000-8000-000000000003']::uuid[])
  as shared_meeting \gset
insert into public.decisions (meeting,body) values (:'private_meeting','A sensitive decision')
  returning id as decision \gset
select c.id as club_lane from public.board_columns c join public.boards b on b.id = c.board
  where b.kind = 'club' and c.semantic = 'todo' \gset
select public.convert_decision(:'decision',:'club_lane','Neutral action','Restricted task',null,'{}',false) as linked_task \gset
select axis_test.ok(public.convert_decision(:'decision',:'club_lane','Neutral action','Restricted task',null,'{}',false)
  = :'linked_task','decision conversion is idempotent');

select axis_test.actor(3);
select axis_test.ok((select count(*) = 0 from public.events),'helper cannot read event budgets');
select axis_test.ok((select count(*) = 0 from public.boards where kind = 'event'),'helper cannot see hidden event board');
select axis_test.ok((select count(*) = 0 from public.tasks where id = :'helper_card'),'helper cannot read event task table');
select axis_test.ok(public.helper_task(:'helper_card')->>'title' = 'Book the room','assigned helper sees tailored task');
select axis_test.ok(not (public.helper_task(:'helper_card') ? 'board'),'helper response omits board ID');
select axis_test.ok((select count(*) = 1 from public.event_calendar()),'helper gets assigned event on calendar');
select axis_test.ok((select count(*) = 1 from public.helper_assignments()),'helper task appears in personal assignments');
select public.helper_progress(:'helper_card','{"status":"review","comment":"Room requested"}',:'helper_version');
select axis_test.ok(public.helper_task(:'helper_card')->>'status' = 'review','helper can update own event task');
select axis_test.ok((select count(*) = 1 from public.meetings where id = :'shared_meeting'),'attendee can read shared meeting');
select axis_test.ok((select count(*) = 0 from public.meetings where id = :'private_meeting'),'attendee cannot read Board-only minutes');
select axis_test.ok((select count(*) = 0 from public.decisions where id = :'decision'),'private decision follows meeting');
select axis_test.denied('select action_task from public.decisions','meeting decisions cannot expose raw task reference');
select axis_test.ok((select count(*) = 0 from public.companies),'member cannot browse pipeline');
select axis_test.ok((select count(*) = 0 from public.applications),'member cannot see recruiting records');

select axis_test.actor(4);
select axis_test.ok(public.helper_task(:'helper_card') is null,'non-assignee cannot read event task projection');
select axis_test.ok((select count(*) = 0 from public.event_calendar()),'unassigned member sees no event calendar entries');
select axis_test.denied(format('select public.helper_progress(%L,%L,%L)',:'helper_card','{"status":"done"}',1),
  'non-assignee cannot move helper card');
select axis_test.actor(5);
select axis_test.ok((select count(*) = 1 from public.event_calendar()),'advisor sees approved safe event');
select axis_test.ok((select count(*) = 0 from public.events),'advisor cannot read raw event plan');
select axis_test.ok((select count(*) = 0 from public.meetings),'uninvited advisor cannot browse meetings');

select axis_test.actor(8);
select jsonb_agg(jsonb_build_object('company','CSV sample ' || seq,'currency','MAD')) as csv_rows
  from generate_series(1,50) seq \gset
select axis_test.ok((public.import_axis_companies(repeat('a',64),:'csv_rows',false,false)->>'valid')::integer = 50,
  '50-row sponsor import preview');
select axis_test.ok((select count(*) = 0 from public.companies),'preview does not commit');
select axis_test.ok((public.import_axis_companies(repeat('a',64),:'csv_rows',true,false)->>'committed')::boolean,
  '50-row sponsor import commit');
select axis_test.ok((public.import_axis_companies(repeat('a',64),:'csv_rows',true,false)->>'already_imported')::boolean,
  'same file import is idempotent');
select axis_test.ok((select count(*) = 50 from public.companies),'no duplicate companies from reimport');
select axis_test.ok((public.import_axis_companies(repeat('b',64),'[{"company":"=PI()","currency":"USD"}]',
  true,false)->>'rejected')::integer = 1,'formula and currency rejected before import');
select axis_test.denied($q$select public.save_company(null,'{"name":"Testing company","stage":"Signed",
  "package":"Gold","offer":2000000,"owner":"10000000-0000-4000-8000-000000000008"}',null)$q$,
  'Gold floor is enforced','23514');
reset role;
set local role service_role;
select public.submit_axis_application('{"name":"Synthetic Applicant","email":"applicant@example.invalid",
 "major":"Engineering","grad_year":2028,"teams":["Software"],"skills":"Test fixture","acknowledged":true}', 'test');
select public.submit_axis_application('{"name":"Synthetic Applicant","email":"APPLICANT@example.invalid",
 "major":"Engineering","grad_year":2028,"teams":["Software"],"skills":"Test fixture","acknowledged":true}', 'test');
reset role;
set local role authenticated;
select axis_test.actor(1);
select axis_test.ok((select count(*) = 1 from public.applications),'applicant address deduplicated');
select id as application from public.applications \gset
select public.review_application(:'application','Reviewed',1);
select public.review_application(:'application','Interview',2);
select public.review_application(:'application','Accepted',3) as acceptance \gset
select axis_test.ok(public.review_application(:'application','Accepted',3) = :'acceptance','acceptance creates one invite');
set local role anon;
select axis_test.denied('select * from public.applications','anonymous cannot list applicants');
select axis_test.denied($q$select public.submit_axis_application('{}','fake')$q$,'anonymous cannot bypass challenge service');
rollback;
