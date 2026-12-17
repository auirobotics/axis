begin;
\ir actors.sql
set local role authenticated;
select axis_test.actor(2);
select public.save_journal('80000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
  '{"website_project":"atlas-pulse","slug":"synthetic-test-log","byline":"Sample team","title":"Fixture log",
    "summary":"A private fixture.","body":"Verified test notes.","date":"2026-12-16"}',null);
select public.review_journal('80000000-0000-4000-8000-000000000001','submit',1,null,false);
select axis_test.denied($q$select public.review_journal('80000000-0000-4000-8000-000000000001',
  'approve',2,null,true)$q$,'lead cannot self-approve publication');
select axis_test.actor(3);
select axis_test.ok((select count(*) = 0 from public.posts),'member cannot see unreviewed journal');
select axis_test.actor(1);
select axis_test.denied($q$select public.review_journal('80000000-0000-4000-8000-000000000001',
  'approve',1,null,true)$q$,'stale revision blocks approval','40001');
select public.review_journal('80000000-0000-4000-8000-000000000001','approve',2,null,true);
select axis_test.ok(public.publication_payload('80000000-0000-4000-8000-000000000001')->>'slug' = 'synthetic-test-log',
  'public payload available only after exact approval');

select public.save_company(null,'{"name":"Sponsor A","stage":"To contact","owner":"10000000-0000-4000-8000-000000000001"}',null) as first_co \gset
select public.save_company(null,'{"name":"Sponsor B","stage":"To contact","owner":"10000000-0000-4000-8000-000000000001"}',null) as second_co \gset
select public.create_source('sponsor','A grant',:'first_co') as source_a \gset
select public.create_source('sponsor','B grant',:'second_co') as source_b \gset
select public.create_allocation('20000000-0000-4000-8000-000000000001',:'source_a',20000,current_date,current_date+20);
select public.create_allocation('20000000-0000-4000-8000-000000000002',:'source_b',15000,current_date,current_date+20);
insert into public.contacts (company,name,email) values (:'first_co','Test sponsor A','sample-6@example.invalid') returning id as contact_a \gset
insert into public.contacts (company,name,email) values (:'second_co','Test sponsor B','contact-b@example.invalid') returning id as contact_b \gset
select axis_test.denied(format($q$select public.publish_sponsor_page(%L,'invalid','Denied',
  array['20000000-0000-4000-8000-000000000002']::uuid[],'{}','[]','{}',true)$q$,:'first_co'),
  'cannot share a project funded by a different sponsor','23514');

select axis_test.actor(3);
select public.edit_profile('Sample Member','Engineering',2028,array['Software'],true,1);
select axis_test.actor(1);
select public.publish_sponsor_page(:'first_co','sponsor-a','Sponsor A update',
  array['20000000-0000-4000-8000-000000000001']::uuid[],'{}',
  '[{"person":"10000000-0000-4000-8000-000000000003","contribution":"Test support"}]','{}',true) as page_a \gset
select public.publish_sponsor_page(:'second_co','sponsor-b','Sponsor B update',
  array['20000000-0000-4000-8000-000000000002']::uuid[],'{}','[]','{}',true) as page_b \gset
select public.grant_sponsor_page(:'page_a',:'contact_a',now()+interval '1 day') as grant_a \gset
select public.grant_sponsor_page(:'page_b',:'contact_b',now()+interval '1 day') as grant_b \gset
select axis_test.denied(format('select public.grant_sponsor_page(%L,%L,null)',:'page_a',:'contact_b'),
  'cross-company grants denied','23514');
select axis_test.ok((public.sponsor_report_payload(:'first_co',current_date,current_date,true)->>'total')::int = 0,
  'financial report reconciles an empty ledger');
select axis_test.ok(not (public.sponsor_report_payload(:'first_co',current_date,current_date,false) ? 'total'),
  'external summary omits money');
select axis_test.actor(6);
select axis_test.ok(public.sponsor_page('sponsor-a')->>'heading' = 'Sponsor A update','own sponsor page available');
select axis_test.ok(public.sponsor_page('sponsor-b') is null,'second sponsor page denied even with known slug');
select axis_test.ok((select count(*) = 0 from public.grants),'sponsor cannot list grants');
select axis_test.ok((select count(*) = 0 from public.page_versions),'sponsor cannot query original revisions');
select axis_test.ok((select count(*) = 0 from public.page_people),'sponsor cannot query profile rows');
select axis_test.ok(not (public.sponsor_page('sponsor-a') ? 'expenses'),'sponsor page excludes expenses');
select axis_test.ok(jsonb_array_length(public.sponsor_page('sponsor-a')->'people') = 1,'consented exact contributor card visible');
select axis_test.denied(format('select public.sponsor_report_payload(%L,current_date,current_date,true)',:'first_co'),
  'sponsor cannot generate financial report');
select axis_test.denied(format('select public.sponsor_report_payload(%L,current_date,current_date,false)',:'first_co'),
  'sponsor cannot generate other reports');
select axis_test.ok(public.publication_payload('80000000-0000-4000-8000-000000000001') is null,
  'sponsor cannot load approved GitHub payload');
select axis_test.actor(3);
select public.edit_profile('Sample Member','Engineering',2028,array['Software'],false,2);
select public.request_privacy_review('erase') as privacy_case \gset
select axis_test.ok(public.request_privacy_review('erase') = :'privacy_case','one open erasure request per person');
select axis_test.ok((select count(*) = 1 from public.my_privacy_reviews()),'member sees safe own privacy case status');
select axis_test.ok((select count(*) = 0 from public.privacy_cases),'member cannot query Board-only case metadata');
select axis_test.ok((public.contribution_summary('10000000-0000-4000-8000-000000000003',current_date-1,current_date)->>'projects')::int = 1,
  'member sees own overlapping project participation');
select axis_test.denied($q$select public.contribution_summary('10000000-0000-4000-8000-000000000002',
  current_date-1,current_date)$q$,'member cannot request another member report');
select axis_test.actor(6);
select axis_test.ok(jsonb_array_length(public.sponsor_page('sponsor-a')->'people') = 0,'consent withdrawal applies without republish');
select axis_test.actor(1);
select public.revoke_sponsor_grant(:'grant_a');
select public.verify_privacy_review(:'privacy_case','Synthetic evidence');
select axis_test.ok((select verified is not null from public.privacy_cases where id = :'privacy_case'),
  'Board verifies privacy review with opaque evidence');
select axis_test.actor(6);
select axis_test.ok(public.sponsor_page('sponsor-a') is null,'revocation invalidates existing JWT');
rollback;
