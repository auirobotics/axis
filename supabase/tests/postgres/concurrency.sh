#!/usr/bin/env bash
set -euo pipefail
psql -Xq -v ON_ERROR_STOP=1 -f supabase/tests/postgres/actors.sql >/dev/null

psql -Xq -v ON_ERROR_STOP=1 <<'SQL' >/dev/null
begin;
set role authenticated;
select axis_test.actor(1);
select public.save_inventory_item('70000000-0000-4000-8000-000000000010',
  '{"name":"Concurrent stock fixture","category":"Hardware","location":"Test","threshold":0,"borrowable":true,"opening":1}',null);
select public.create_source('AUI','Concurrent funding fixture',null) as shared_source \gset
select public.create_allocation('20000000-0000-4000-8000-000000000001',:'shared_source',10000,current_date-1,current_date+1);
select axis_test.actor(2);
select public.save_purchase_request('72000000-0000-4000-8000-000000000011',
  '{"project":"20000000-0000-4000-8000-000000000001","item":"Competing request one","link":"https://example.invalid/a","cost":9000,"reason":"Test"}',null);
select axis_test.actor(3);
select public.save_purchase_request('72000000-0000-4000-8000-000000000012',
  '{"project":"20000000-0000-4000-8000-000000000001","item":"Competing request two","link":"https://example.invalid/b","cost":9000,"reason":"Test"}',null);
commit;
SQL

race() {
  local first_sql=$1 second_sql=$2 expected=$3 first_result second_result first_pid second_pid
  local temporary
  temporary=$(mktemp -d)
  psql -Xq -v ON_ERROR_STOP=1 -c "$first_sql" > "$temporary/first" 2>&1 &
  first_pid=$!
  psql -Xq -v ON_ERROR_STOP=1 -c "$second_sql" > "$temporary/second" 2>&1 &
  second_pid=$!
  first_result=0
  second_result=0
  wait "$first_pid" || first_result=$?
  wait "$second_pid" || second_result=$?
  if (( (first_result == 0) + (second_result == 0) != 1 )) ||
    ! grep -Fq "$expected" "$temporary/first" "$temporary/second"; then
    cat "$temporary/first" "$temporary/second" >&2
    rm -rf "$temporary"
    return 1
  fi
  rm -rf "$temporary"
}

race "set role authenticated; select axis_test.actor(2); select public.borrow_item(
  '70000000-0000-4000-8000-000000000010',1,now()+interval '1 day','71000000-0000-4000-8000-000000000011'); select pg_sleep(.25);" \
  "set role authenticated; select axis_test.actor(3); select public.borrow_item(
  '70000000-0000-4000-8000-000000000010',1,now()+interval '1 day','71000000-0000-4000-8000-000000000012'); select pg_sleep(.25);" \
  'Requested quantity is unavailable'
race "set role authenticated; select axis_test.actor(1); select public.decide_purchase_request(
  '72000000-0000-4000-8000-000000000011',true,(select id from public.allocations), 'Approve',null,1); select pg_sleep(.25);" \
  "set role authenticated; select axis_test.actor(8); select public.decide_purchase_request(
  '72000000-0000-4000-8000-000000000012',true,(select id from public.allocations),'Approve',null,1); select pg_sleep(.25);" \
  'The allocation is short'
printf '%s\n' 'Concurrent last-unit checkout and competing reservations passed.'
