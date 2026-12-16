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
