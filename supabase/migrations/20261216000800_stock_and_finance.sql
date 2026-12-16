begin;

create table public.images (
  id uuid primary key default gen_random_uuid(),
  purpose text not null check (purpose in ('project','event','inventory','receipt','journal','page','logo')),
  parent uuid not null,
  object_key text not null unique,
  mime text not null check (mime in ('image/jpeg','image/png','image/webp')),
  bytes integer not null check (bytes between 1 and 5242880),
  width integer,
  height integer,
  digest text not null check (digest ~ '^[a-f0-9]{64}$'),
  alt text not null check (length(btrim(alt)) between 1 and 500),
  uploader uuid not null references public.people,
  state text not null default 'pending' check (state in ('pending','ready','rejected')),
  sponsor_consent boolean not null default false,
  public_consent boolean not null default false,
  evidence_ref text,
  check (state <> 'ready' or (mime = 'image/webp' and width > 0 and height > 0
    and width::bigint * height <= 16000000 and bytes <= 1048576))
);

create table public.items (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 180),
  category text not null check (length(btrim(category)) between 1 and 90),
  location text not null check (length(btrim(location)) between 1 and 160),
  photo uuid references public.images,
  threshold integer not null check (threshold >= 0),
  borrowable boolean not null
);
create table public.stock_moves (
  id uuid primary key default gen_random_uuid(),
  item uuid not null references public.items,
  delta integer not null check (delta <> 0),
  reason text not null check (length(btrim(reason)) between 1 and 1000),
  expense uuid,
  actor uuid not null references public.people,
  operation uuid not null unique
);
create table public.loans (
  id uuid primary key,
  item uuid not null references public.items,
  borrower uuid not null references public.people,
  units integer not null check (units > 0),
  checked_out timestamptz not null default now(),
  due timestamptz not null check (due > checked_out),
  returned timestamptz,
  returned_by uuid references public.people,
  check ((returned is null) = (returned_by is null))
);

create table public.sources (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('sponsor','AUI','other')),
  company uuid references public.companies,
  label text not null check (length(btrim(label)) between 1 and 180),
  check ((kind = 'sponsor') = (company is not null))
);

create table public.allocations (
  id uuid primary key default gen_random_uuid(),
  project uuid not null references public.projects,
  source uuid not null references public.sources,
  amount bigint not null check (amount between 0 and 1000000000000),
  starts date not null,
  ends date not null check (ends >= starts)
);

create table public.requests (
  id uuid primary key,
  requester uuid not null references public.people,
  item text not null check (length(btrim(item)) between 1 and 180),
  link public.axis_https not null,
  cost bigint not null check (cost between 1 and 1000000000000),
  project uuid not null references public.projects,
  reason text not null check (length(btrim(reason)) between 1 and 5000),
  state text not null default 'pending' check (state in ('pending','approved','rejected','purchased','cancelled')),
  response text check (length(btrim(response)) between 1 and 5000),
  decided_by uuid references public.people,
  decided_at timestamptz
);

create table public.commitments (
  id uuid primary key default gen_random_uuid(),
  request uuid not null unique references public.requests,
  allocation uuid not null references public.allocations,
  reserved bigint not null check (reserved > 0),
  released timestamptz,
  override_reason text,
  approved_by uuid not null references public.people
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  request uuid references public.requests,
  project uuid not null references public.projects,
  source uuid not null references public.sources,
  allocation uuid not null references public.allocations,
  amount bigint not null,
  spent date not null,
  receipt uuid not null references public.images,
  description text not null check (length(btrim(description)) between 1 and 5000),
  actor uuid not null references public.people,
  reverses uuid unique references public.expenses,
  override_reason text,
  operation uuid not null unique,
  check ((reverses is null and amount > 0) or (reverses is not null and amount < 0))
);
alter table public.stock_moves add foreign key (expense) references public.expenses;
alter table public.projects add foreign key (cover) references public.images;

do $$
declare target text;
begin
  foreach target in array array['images','items','stock_moves','loans','sources','allocations','requests','commitments','expenses'] loop
    perform axis_private.prepare_table(('public.' || target)::regclass,
      target in ('images','items','sources','allocations','requests'));
    if target <> 'images' then execute format('grant select on public.%I to authenticated',target); end if;
    execute format('create trigger axis_audit after insert or update or delete on public.%I
      for each row execute function axis_private.log_change()',target);
  end loop;
end;
$$;
create unique index sponsor_source on public.sources(company) where kind = 'sponsor' and deleted_at is null;
create index allocated_pair on public.allocations(project,source,starts) where deleted_at is null;
create index stock_item on public.stock_moves(item);
create index loans_open on public.loans(item,borrower) where returned is null;
create index requests_owner on public.requests(requester,project) where deleted_at is null;
create index active_commitments on public.commitments(allocation) where released is null;
create index expenses_allocation on public.expenses(allocation,spent);
create unique index one_purchase_per_request on public.expenses(request) where request is not null and reverses is null;

do $$
declare target text;
begin
  foreach target in array array['stock_moves','sources','allocations','commitments','expenses'] loop
    execute format('create policy %I on public.%I for select to authenticated using (
      (select axis_private.is_board())%s)',target || '_read',target,
      case when target in ('sources','allocations') then ' and deleted_at is null' else '' end);
  end loop;
end;
$$;
create policy items_read on public.items for select to authenticated using (
  deleted_at is null and (select axis_private.is_member()));
create policy loans_read on public.loans for select to authenticated using (
  (select axis_private.is_board()) or ((select axis_private.is_member()) and borrower = (select axis_private.actor())));
create policy requests_read on public.requests for select to authenticated using (
  deleted_at is null and ((select axis_private.is_board()) or
    ((select axis_private.is_member()) and requester = (select axis_private.actor()))));

create function axis_private.stock(item_id uuid)
returns table (on_hand bigint, borrowed bigint, available bigint)
language sql stable set search_path = '' as $$
  with counts as (
    select (select coalesce(sum(s.delta),0) from public.stock_moves s where s.item = item_id) as hand,
      (select coalesce(sum(l.units),0) from public.loans l where l.item = item_id and l.returned is null) as checked_out
  ) select hand,checked_out,hand - checked_out from counts;
$$;
revoke all on function axis_private.stock(uuid) from public, anon, authenticated;

create function public.inventory_catalogue()
returns table (id uuid,name text,category text,location text,photo uuid,borrowable boolean,
  available bigint,version integer,threshold integer)
language sql stable security definer set search_path = '' as $$
  select i.id,i.name,i.category,i.location,i.photo,i.borrowable,s.available,i.version,case when axis_private.is_board() then i.threshold end
  from public.items i cross join lateral axis_private.stock(i.id) s
  where (select axis_private.is_member()) and i.deleted_at is null order by i.name,i.id;
$$;

create function axis_private.post_stock(item_id uuid, quantity integer, explanation text, operation_id uuid,
  expense_id uuid default null)
returns uuid language plpgsql set search_path = '' as $$
declare movement uuid;
declare original public.stock_moves;
declare current_count bigint;
begin
  perform 1 from public.items where id = item_id and deleted_at is null for update;
  if not found then raise exception 'Item unavailable' using errcode = '42501'; end if;
  select * into original from public.stock_moves where operation = operation_id;
  if found then
    if original.item = item_id and original.delta = quantity and original.expense is not distinct from expense_id
      then return original.id; end if;
    raise exception 'Stock operation ID already used' using errcode = '23514';
  end if;
  select available into current_count from axis_private.stock(item_id);
  if current_count + quantity < 0 then
    raise exception 'Available stock cannot be negative' using errcode = '23514';
  end if;
  insert into public.stock_moves (item,delta,reason,expense,actor,operation)
    values (item_id,quantity,explanation,expense_id,axis_private.actor(),operation_id) returning id into movement;
  return movement;
end;
$$;

create function public.save_inventory_item(item_id uuid, details jsonb, expected integer default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare opening integer := coalesce((details->>'opening')::integer,0);
begin
  if not axis_private.is_board() then raise exception 'Access unavailable' using errcode = '42501'; end if;
  if opening < 0 then raise exception 'Starting quantity cannot be negative' using errcode = '23514'; end if;
  if expected is null then
    insert into public.items (id,name,category,location,threshold,borrowable)
    values (item_id,btrim(details->>'name'),btrim(details->>'category'),btrim(details->>'location'),
      (details->>'threshold')::integer,(details->>'borrowable')::boolean) on conflict (id) do nothing;
    if found and opening > 0 then perform axis_private.post_stock(item_id,opening,'Opening stock',item_id); end if;
  else
    update public.items set name = btrim(details->>'name'),category = btrim(details->>'category'),
      location = btrim(details->>'location'),threshold = (details->>'threshold')::integer,
      borrowable = (details->>'borrowable')::boolean where id = item_id and deleted_at is null and version = expected;
    if not found then raise exception 'Item changed. Refresh and retry.' using errcode = '40001'; end if;
  end if;
  return item_id;
end;
$$;

create function public.adjust_stock(item_id uuid, quantity integer, explanation text, operation_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  if not axis_private.is_board() then raise exception 'Access unavailable' using errcode = '42501'; end if;
  return axis_private.post_stock(item_id,quantity,btrim(explanation),operation_id);
end;
$$;

create function public.borrow_item(item_id uuid, units_count integer, due_back timestamptz, loan_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare subject uuid := axis_private.actor();
declare previous public.loans;
declare allowed boolean;
declare available_units bigint;
begin
  if not axis_private.is_member() then raise exception 'Access unavailable' using errcode = '42501'; end if;
  select borrowable into allowed from public.items where id = item_id and deleted_at is null for update;
  if not found or not allowed then raise exception 'Item is unavailable for loan' using errcode = '23514'; end if;
  select * into previous from public.loans where id = loan_id;
  if found then
    if previous.borrower = subject and previous.item = item_id and previous.units = units_count then return loan_id; end if;
    raise exception 'Loan identifier already in use' using errcode = '23514';
  end if;
  select available into available_units from axis_private.stock(item_id);
  if units_count is null or units_count < 1 or units_count > available_units then
    raise exception 'Requested quantity is unavailable' using errcode = '23514';
  end if;
  insert into public.loans (id,item,borrower,units,due) values (loan_id,item_id,subject,units_count,due_back);
  return loan_id;
end;
$$;

create function public.return_item(loan_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare loan_row public.loans;
begin
  select * into loan_row from public.loans where id = loan_id;
  if not found or not axis_private.is_member() or
      (loan_row.borrower <> axis_private.actor() and not axis_private.is_board()) then
    raise exception 'Loan unavailable' using errcode = '42501';
  end if;
  perform 1 from public.items where id = loan_row.item for update;
  update public.loans set returned = now(), returned_by = axis_private.actor()
    where id = loan_id and returned is null;
end;
$$;

create function public.trash_inventory_item(item_id uuid, expected integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not axis_private.is_board() then raise exception 'Access unavailable' using errcode = '42501'; end if;
  perform 1 from public.items where id = item_id and deleted_at is null for update;
  if exists (select 1 from public.loans where item = item_id and returned is null) then
    raise exception 'Return open loans before removing this item' using errcode = '23514';
  end if;
  update public.items set deleted_at = now(), deleted_by = axis_private.actor(), purge_at = now()+interval '30 days'
    where id = item_id and version = expected and deleted_at is null;
  if not found then raise exception 'Item changed. Refresh and retry.' using errcode = '40001'; end if;
end;
$$;

create function public.create_source(source_kind text, source_label text, sponsor_company uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare source_id uuid;
begin
  if not axis_private.is_board() then raise exception 'Access unavailable' using errcode = '42501'; end if;
  if sponsor_company is not null and not exists (select 1 from public.companies
    where id = sponsor_company and deleted_at is null) then raise exception 'Company unavailable' using errcode = '23514'; end if;
  insert into public.sources (kind,company,label) values (source_kind,sponsor_company,btrim(source_label)) returning id into source_id;
  return source_id;
end;
$$;

create function public.create_allocation(project_id uuid, source_id uuid, cents bigint, starts_on date, ends_on date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare allocation_id uuid;
begin
  if not axis_private.is_board() then raise exception 'Access unavailable' using errcode = '42501'; end if;
  if not axis_private.project_scope(project_id,'manage') or not exists (
    select 1 from public.sources where id = source_id and deleted_at is null
  ) then raise exception 'Project or source unavailable' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(project_id::text || source_id::text,751608));
  if exists (select 1 from public.allocations a where a.project = project_id and a.source = source_id
    and a.deleted_at is null and daterange(a.starts,a.ends,'[]') && daterange(starts_on,ends_on,'[]'))
    then raise exception 'Allocation periods overlap for this source and project' using errcode = '23514'; end if;
  insert into public.allocations (project,source,amount,starts,ends)
    values (project_id,source_id,cents,starts_on,ends_on) returning id into allocation_id;
  return allocation_id;
end;
$$;

create function axis_private.balance(allocation_id uuid)
returns table (committed bigint, spent bigint, available bigint)
language sql stable set search_path = '' as $$
  with totals as (
    select a.amount, (select coalesce(sum(c.reserved),0)::bigint from public.commitments c
      where c.allocation = a.id and c.released is null) as reserved,
      (select coalesce(sum(e.amount),0)::bigint from public.expenses e where e.allocation = a.id) as net
    from public.allocations a where a.id = allocation_id
  ) select reserved,net,amount-reserved-net from totals;
$$;
revoke all on function axis_private.balance(uuid) from public, anon, authenticated;

create function public.finance_totals()
returns table (id uuid,project uuid,source uuid,starts date,ends date,allocated bigint,committed bigint,spent bigint,available bigint)
language sql stable security definer set search_path = '' as $$
  select a.id,a.project,a.source,a.starts,a.ends,a.amount,b.committed,b.spent,b.available
  from public.allocations a cross join lateral axis_private.balance(a.id) b
  where (select axis_private.is_board()) and a.deleted_at is null order by a.starts,a.id;
$$;

create function public.save_purchase_request(request_id uuid, details jsonb, expected integer default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare subject uuid := axis_private.actor();
declare project_id uuid := (details->>'project')::uuid;
begin
  if not axis_private.is_member() or not axis_private.project_scope(project_id,'work')
    or not exists (select 1 from public.memberships m where m.project = project_id
      and m.person = subject and m."end" is null) then
    raise exception 'Select a current project membership' using errcode = '42501';
  end if;
  if expected is null then
    insert into public.requests (id,requester,item,link,cost,project,reason)
    values (request_id,subject,btrim(details->>'item'),details->>'link',(details->>'cost')::bigint,
      project_id,btrim(details->>'reason')) on conflict (id) do nothing;
    if not found and not exists (select 1 from public.requests r where r.id = request_id and r.requester = subject
      and r.deleted_at is null) then raise exception 'Request unavailable' using errcode = '42501'; end if;
  else
    update public.requests r set item = btrim(details->>'item'), link = details->>'link',
      cost = (details->>'cost')::bigint, project = project_id, reason = btrim(details->>'reason')
      where r.id = request_id and r.requester = subject and r.state = 'pending'
      and r.deleted_at is null and r.version = expected;
    if not found then raise exception 'Request unavailable or changed' using errcode = '40001'; end if;
  end if;
  return request_id;
end;
$$;

create function public.withdraw_purchase_request(request_id uuid, expected integer) returns void
language plpgsql security definer set search_path = '' as $$
declare entry public.requests;
begin
  select * into entry from public.requests where id = request_id and deleted_at is null for update;
  if not found or not axis_private.is_member() or
    (not axis_private.is_board() and entry.requester <> axis_private.actor()) then
    raise exception 'Request unavailable' using errcode = '42501';
  end if;
  if entry.state = 'cancelled' then return; end if;
  if entry.version <> expected or (entry.state <> 'pending' and
    (entry.state <> 'approved' or not axis_private.is_board())) then
    raise exception 'Request unavailable or changed' using errcode = '40001';
  end if;
  perform 1 from public.allocations a join public.commitments c on c.allocation = a.id
    where c.request = request_id for update of a;
  update public.commitments set released = now() where request = request_id and released is null;
  update public.requests set state = 'cancelled' where id = request_id;
end;
$$;

create function axis_private.finance_override(request_id uuid, explanation text)
returns void language plpgsql set search_path = '' as $$
declare officer uuid;
begin
  if length(btrim(coalesce(explanation,''))) not between 1 and 1000 then
    raise exception 'The allocation is short. Enter a documented override.' using errcode = '23514';
  end if;
  insert into public.audit (actor,action,object_type,object_id)
    values (axis_private.actor(),'overspend_override','requests',request_id);
  for officer in select distinct person from public.roles where role = 'Board' and "end" is null loop
    perform axis_private.notify(officer,'overspend','request',request_id,'overspend:' || request_id || ':' ||
      (select version from public.requests where id = request_id),false);
  end loop;
end;
$$;
revoke all on function axis_private.finance_override(uuid,text) from public, anon, authenticated;

create function public.decide_purchase_request(request_id uuid, approve boolean, allocation_id uuid,
  decision_comment text, override_note text, expected integer) returns void
language plpgsql security definer set search_path = '' as $$
declare entry public.requests;
declare allocated public.allocations;
declare today date := (now() at time zone 'Africa/Casablanca')::date;
declare free_cents bigint;
begin
  if not axis_private.is_board() then raise exception 'Access unavailable' using errcode = '42501'; end if;
  select * into entry from public.requests where id = request_id and deleted_at is null for update;
  if not found then raise exception 'Request unavailable' using errcode = '42501'; end if;
  if not coalesce(length(btrim(decision_comment)) between 1 and 5000,false) then
    raise exception 'A decision comment is required' using errcode = '23514';
  end if;
  if entry.state = (case when approve then 'approved' else 'rejected' end)
    and entry.response = btrim(decision_comment) then return; end if;
  if entry.version <> expected or entry.state <> 'pending' then
    raise exception 'Request unavailable or changed' using errcode = '40001';
  end if;
  if approve then
    select * into allocated from public.allocations a where a.id = allocation_id
      and a.project = entry.project and a.deleted_at is null and today between a.starts and a.ends for update;
    if not found then raise exception 'Select a current allocation for this project' using errcode = '23514'; end if;
    select available into free_cents from axis_private.balance(allocated.id);
    if free_cents < entry.cost then perform axis_private.finance_override(request_id,override_note); end if;
    insert into public.commitments (request,allocation,reserved,override_reason,approved_by)
      values (request_id,allocated.id,entry.cost,case when free_cents < entry.cost then btrim(override_note) end,
        axis_private.actor());
  end if;
  update public.requests set state = case when approve then 'approved' else 'rejected' end,
    response = btrim(decision_comment), decided_by = axis_private.actor(), decided_at = now()
    where id = request_id;
end;
$$;

create function public.post_purchase(request_id uuid, receipt_id uuid, actual bigint, spent_on date,
  override_note text, operation_id uuid, stock_item_id uuid default null, stock_units integer default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare entry public.requests;
declare committed public.commitments;
declare allocated public.allocations;
declare existing public.expenses;
declare expense_id uuid;
declare remaining bigint;
begin
  if not axis_private.is_board() then raise exception 'Access unavailable' using errcode = '42501'; end if;
  select * into entry from public.requests where id = request_id and deleted_at is null for update;
  if not found then raise exception 'Request unavailable' using errcode = '42501'; end if;
  select * into existing from public.expenses where operation = operation_id
    or (request = request_id and reverses is null);
  if found then
    if existing.request = request_id and existing.operation = operation_id and existing.amount = actual
      and existing.receipt = receipt_id and existing.spent = spent_on then return existing.id; end if;
    raise exception 'A purchase has already been posted for this request' using errcode = '23514';
  end if;
  if entry.state <> 'approved' or actual is null or actual not between 1 and 1000000000000 then
    raise exception 'An approved request and positive actual amount are required' using errcode = '23514';
  end if;
  select * into committed from public.commitments where request = request_id and released is null;
  select * into allocated from public.allocations a where a.id = committed.allocation and a.deleted_at is null
    and spent_on between a.starts and a.ends for update;
  if not found then raise exception 'Purchase date falls outside the allocation' using errcode = '23514'; end if;
  if not exists (select 1 from public.images where id = receipt_id and purpose = 'receipt'
    and parent = request_id and state = 'ready' and deleted_at is null) then
    raise exception 'Upload a verified receipt for this request' using errcode = '23514';
  end if;
  select available + committed.reserved into remaining from axis_private.balance(allocated.id);
  if remaining < actual then perform axis_private.finance_override(request_id,override_note); end if;
  if (stock_item_id is null) <> (stock_units is null) or (stock_units is not null and stock_units < 1) then
    raise exception 'Provide both the inventory item and a positive stock quantity' using errcode = '23514';
  end if;
  insert into public.expenses (request,project,source,allocation,amount,spent,receipt,description,actor,override_reason,operation)
  values (request_id,entry.project,allocated.source,allocated.id,actual,spent_on,receipt_id,entry.item,
    axis_private.actor(),case when remaining < actual then btrim(override_note) end,operation_id)
  returning id into expense_id;
  if stock_item_id is not null then
    perform axis_private.post_stock(stock_item_id,stock_units,'Purchase receipt',operation_id,expense_id);
  end if;
  update public.commitments set released = now() where id = committed.id;
  update public.requests set state = 'purchased' where id = request_id;
  return expense_id;
end;
$$;

create function public.reverse_expense(expense_id uuid, explanation text, operation_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare original public.expenses;
declare previous uuid;
begin
  if not axis_private.is_board() then raise exception 'Access unavailable' using errcode = '42501'; end if;
  select * into original from public.expenses where id = expense_id and reverses is null for update;
  if not found then raise exception 'Original expense unavailable' using errcode = '42501'; end if;
  select id into previous from public.expenses where reverses = expense_id;
  if found then return previous; end if;
  perform 1 from public.allocations where id = original.allocation for update;
  insert into public.expenses (request,project,source,allocation,amount,spent,receipt,description,actor,reverses,operation)
  values (original.request,original.project,original.source,original.allocation,-original.amount,original.spent,original.receipt,
    btrim(explanation),axis_private.actor(),expense_id,operation_id) returning id into previous;
  return previous;
end;
$$;

do $$
declare target regprocedure;
begin
  foreach target in array array[
    'public.inventory_catalogue()'::regprocedure,'public.save_inventory_item(uuid,jsonb,integer)'::regprocedure,
    'public.adjust_stock(uuid,integer,text,uuid)'::regprocedure,'public.borrow_item(uuid,integer,timestamptz,uuid)'::regprocedure,
    'public.return_item(uuid)'::regprocedure,'public.trash_inventory_item(uuid,integer)'::regprocedure,
    'public.create_source(text,text,uuid)'::regprocedure,'public.create_allocation(uuid,uuid,bigint,date,date)'::regprocedure,
    'public.finance_totals()'::regprocedure,'public.save_purchase_request(uuid,jsonb,integer)'::regprocedure,
    'public.withdraw_purchase_request(uuid,integer)'::regprocedure,
    'public.decide_purchase_request(uuid,boolean,uuid,text,text,integer)'::regprocedure,
    'public.post_purchase(uuid,uuid,bigint,date,text,uuid,uuid,integer)'::regprocedure,
    'public.reverse_expense(uuid,text,uuid)'::regprocedure
  ] loop
    execute format('revoke all on function %s from public, anon',target);
    execute format('grant execute on function %s to authenticated',target);
  end loop;
end;
$$;
commit;
