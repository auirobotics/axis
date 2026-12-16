#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${AXIS_DATABASE_URL:?}" "${AXIS_DATABASE_CA:?}" "${AXIS_R2_ENDPOINT:?}"
: "${AXIS_BACKUP_BUCKET:?}" "${AXIS_BACKUP_AGE_RECIPIENT:?}"
: "${AXIS_BACKUP_ACCESS_KEY_ID:?}" "${AXIS_BACKUP_SECRET_ACCESS_KEY:?}"
if [[ "$AXIS_DATABASE_URL" == *\?* ]]; then
  echo "Use a database URL without query parameters. The backup enforces verified TLS." >&2
  exit 1
fi

scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
export PGDATABASE="$AXIS_DATABASE_URL" PGSSLMODE=verify-full PGSSLROOTCERT="$scratch/ca.pem"
printf '%s\n' "$AXIS_DATABASE_CA" > "$PGSSLROOTCERT"

psql -X -qAt -v ON_ERROR_STOP=1 > "$scratch/manifest.json" <<'SQL'
select jsonb_build_object(
  'format', 1,
  'created_at', now(),
  'postgres', current_setting('server_version'),
  'people', (select count(*) from public.people),
  'projects', (select count(*) from public.projects),
  'boards', (select count(*) from public.boards),
  'tasks', (select count(*) from public.tasks),
  'schema_version', coalesce((
    select max(version) from supabase_migrations.schema_migrations
  ), '')
);
SQL

pg_dump --format=custom --compress=gzip:6 --no-owner --schema=public --schema=axis_private   --exclude-table=axis_private.request_counts --file="$scratch/axis.dump"
pg_restore --list "$scratch/axis.dump" > "$scratch/toc.txt"
for required in people identities roles projects boards tasks; do
  if ! rg -q "TABLE DATA public $required " "$scratch/toc.txt"; then
    echo "Required table missing from backup: $required" >&2
    exit 1
  fi
done
(
  cd "$scratch"
  sha256sum axis.dump > SHA256SUMS
  tar -cf - axis.dump manifest.json SHA256SUMS | age -r "$AXIS_BACKUP_AGE_RECIPIENT" -o backup.tar.age
)

name="db/$(date -u +%Y-%m-%dT%H-%M-%SZ).tar.age"
export AWS_ACCESS_KEY_ID="$AXIS_BACKUP_ACCESS_KEY_ID" AWS_SECRET_ACCESS_KEY="$AXIS_BACKUP_SECRET_ACCESS_KEY"
export AWS_DEFAULT_REGION=auto AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
destination="s3://$AXIS_BACKUP_BUCKET/$name"
aws --endpoint-url "$AXIS_R2_ENDPOINT" s3 cp "$scratch/backup.tar.age" "$destination" --only-show-errors
aws --endpoint-url "$AXIS_R2_ENDPOINT" s3 cp "$destination" "$scratch/download.tar.age" --only-show-errors
cmp -s "$scratch/backup.tar.age" "$scratch/download.tar.age"
node scripts/call-job.mjs verify-backup
