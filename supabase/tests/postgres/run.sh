#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../../.."
scratch=$(mktemp -d)
cleanup() {
  pg_ctl -D "$scratch/db" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$scratch"
}
trap cleanup EXIT
initdb -D "$scratch/db" --auth=trust --no-sync >"$scratch/init.log"
pg_ctl -D "$scratch/db" -l "$scratch/postgres.log" -o "-k $scratch -c listen_addresses=''" -w start
export PGHOST="$scratch" PGDATABASE=postgres PGPORT=5432
psql -X -q -v ON_ERROR_STOP=1 -f supabase/tests/postgres/provider-stubs.sql
for migration in supabase/migrations/*.sql; do
  printf 'Applying %s\n' "$migration"
  psql -X -q -v ON_ERROR_STOP=1 -f "$migration" >/dev/null
done
if [[ -f supabase/seed.sql ]]; then
  psql -X -q -v ON_ERROR_STOP=1 -f supabase/seed.sql
fi
for suite in supabase/tests/postgres/*.test.sql; do
  [[ -f "$suite" ]] || continue
  printf 'Running %s\n' "$suite"
  psql -X -q -v ON_ERROR_STOP=1 -f "$suite"
done
bash supabase/tests/postgres/concurrency.sh

printf 'Testing isolated PostgreSQL restore\n'
pg_dump --format=custom --no-owner --schema=public --schema=axis_private --file="$scratch/axis.dump"
createdb axis_restore
PGDATABASE=axis_restore psql -Xq -v ON_ERROR_STOP=1 -f supabase/tests/postgres/provider-stubs.sql
pg_restore --list "$scratch/axis.dump" | sed '/ SCHEMA - public /d' > "$scratch/restore-toc.txt"
pg_restore --dbname=axis_restore --exit-on-error --use-list="$scratch/restore-toc.txt" "$scratch/axis.dump"
counts='select (select count(*) from public.people),(select count(*) from public.tasks),(select count(*) from public.loans),(select count(*) from public.commitments);'
original=$(psql -XqAt -v ON_ERROR_STOP=1 -c "$counts")
restored=$(PGDATABASE=axis_restore psql -XqAt -v ON_ERROR_STOP=1 -c "$counts")
[[ "$original" == "$restored" ]]
PGDATABASE=axis_restore psql -XqAt -v ON_ERROR_STOP=1 <<'SQL'
set role authenticated;
do $$
begin
  if exists (select 1 from public.tasks) or exists (select 1 from public.requests) then
    raise exception 'After restore, an unbound session could read private data';
  end if;
end;
$$;
SQL
printf 'Isolated restore counts and unbound-session denial passed.\n'
