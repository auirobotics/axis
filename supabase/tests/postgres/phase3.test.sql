begin;
\ir actors.sql
set local role authenticated;
select axis_test.actor(1);
select public.save_inventory_item('70000000-0000-4000-8000-000000000001',
  '{"name":"Test motor","category":"Electrical","location":"Fixture room","threshold":0,
    "borrowable":true,"opening":1}',null);
select public.create_source('AUI','Synthetic AUI allocation',null) as source \gset
select public.create_allocation('20000000-0000-4000-8000-000000000001',:'source',10000,
  current_date-10,current_date+10) as allocation \gset
select axis_test.denied(format('select public.create_allocation(%L,%L,1,current_date,current_date+2)',
  '20000000-0000-4000-8000-000000000001',:'source'),'overlapping allocation rejected','23514');
select axis_test.actor(3);
select axis_test.ok((select available = 1 from public.inventory_catalogue()),'Member sees computed stock');
select axis_test.ok((select count(*) = 0 from public.stock_moves),'Member cannot see stock ledger');
select axis_test.ok((select count(*) = 0 from public.allocations),'Member cannot see allocation');
select public.borrow_item('70000000-0000-4000-8000-000000000001',1,now()+interval '1 day',
  '71000000-0000-4000-8000-000000000001');
select public.borrow_item('70000000-0000-4000-8000-000000000001',1,now()+interval '1 day',
  '71000000-0000-4000-8000-000000000001');
select axis_test.ok((select count(*) = 1 from public.loans),'repeat checkout does not consume another unit');
select public.save_purchase_request('72000000-0000-4000-8000-000000000001',
  '{"project":"20000000-0000-4000-8000-000000000001","item":"Test coupler","link":"https://example.invalid/item",
    "cost":9000,"reason":"Fixture"}',null);
select axis_test.denied(format('select public.decide_purchase_request(%L,true,%L,%L,null,1)',
  '72000000-0000-4000-8000-000000000001',:'allocation','Yes'),'Member cannot approve own request');

select axis_test.actor(4);
select axis_test.ok((select available = 0 from public.inventory_catalogue()),'no last unit available');
select axis_test.ok((select count(*) = 0 from public.loans),'other Member cannot see borrower');
select axis_test.ok((select count(*) = 0 from public.requests),'other Member cannot see request');
select axis_test.denied($q$select public.borrow_item('70000000-0000-4000-8000-000000000001',1,
  now()+interval '1 day','71000000-0000-4000-8000-000000000002')$q$,'last unit cannot be borrowed twice','23514');
select axis_test.denied($q$select public.return_item('71000000-0000-4000-8000-000000000001')$q$,
  'other Member cannot return loan');
select axis_test.actor(5);
select axis_test.ok((select count(*) = 0 from public.inventory_catalogue()),'Advisor cannot see inventory');
select axis_test.actor(6);
select axis_test.ok((select count(*) = 0 from public.finance_totals()),'Sponsor cannot see finance totals');

select axis_test.actor(8);
select axis_test.ok((select count(*) = 1 from public.loans),'Treasurer sees all loans');
select axis_test.denied($q$select public.trash_inventory_item('70000000-0000-4000-8000-000000000001',1)$q$,
  'cannot remove item with open loans','23514');
select axis_test.denied($q$select public.adjust_stock('70000000-0000-4000-8000-000000000001',-1,'Test',
  '73000000-0000-4000-8000-000000000001')$q$,'cannot adjust below borrowed quantity','23514');
select public.decide_purchase_request('72000000-0000-4000-8000-000000000001',true,:'allocation','Go ahead',null,1);
select axis_test.ok((select available = 1000 and committed = 9000 and spent = 0 from public.finance_totals()),
  'approval reserves exact centimes');
select axis_test.denied($q$select public.post_purchase('72000000-0000-4000-8000-000000000001',
  '74000000-0000-4000-8000-000000000001',7000,current_date,null,'73000000-0000-4000-8000-000000000002')$q$,
  'missing receipt blocks purchase','23514');
reset role;
insert into public.images (id,purpose,parent,object_key,mime,bytes,width,height,digest,alt,uploader,state)
values ('74000000-0000-4000-8000-000000000001','receipt','72000000-0000-4000-8000-000000000001',
  'test/receipt.webp','image/webp',20,100,100,repeat('a',64),'Synthetic receipt',
  '10000000-0000-4000-8000-000000000008','ready');
set local role authenticated;
select axis_test.actor(3);
select axis_test.ok(public.axis_image_access('74000000-0000-4000-8000-000000000001') is null,'Requester cannot read receipt asset');
select axis_test.ok((select state = 'approved' and response = 'Go ahead' from public.requests),'Requester can read decision only');
select public.return_item('71000000-0000-4000-8000-000000000001');
select public.return_item('71000000-0000-4000-8000-000000000001');
select axis_test.ok((select available = 1 from public.inventory_catalogue()),'repeated return has no second effect');
select axis_test.actor(1);
select axis_test.denied($q$select public.post_purchase('72000000-0000-4000-8000-000000000001',
  '74000000-0000-4000-8000-000000000001',11000,current_date,null,'73000000-0000-4000-8000-000000000002')$q$,
  'new overspend needs override','23514');
select public.post_purchase('72000000-0000-4000-8000-000000000001','74000000-0000-4000-8000-000000000001',
  7000,current_date,null,'73000000-0000-4000-8000-000000000002','70000000-0000-4000-8000-000000000001',2) as expense \gset
select axis_test.ok(public.post_purchase('72000000-0000-4000-8000-000000000001','74000000-0000-4000-8000-000000000001',
  7000,current_date,null,'73000000-0000-4000-8000-000000000002','70000000-0000-4000-8000-000000000001',2)
  = :'expense','purchase retries preserve expense identity');
select axis_test.ok((select available = 3 from public.inventory_catalogue()),'purchase adds stock once');
select axis_test.ok((select spent = 7000 and committed = 0 and available = 3000 from public.finance_totals()),
  'spent replaces reservation');
select public.reverse_expense(:'expense','Test reversal','73000000-0000-4000-8000-000000000003');
select axis_test.ok((select spent = 0 and available = 10000 from public.finance_totals()),'reversal makes net expense zero');
select axis_test.denied('update public.expenses set amount = 10','Board cannot rewrite expense ledger');
rollback;
