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

coproc AXIS_SNAPSHOT { psql -X -qAt -v ON_ERROR_STOP=1; }
snapshot_pid=$AXIS_SNAPSHOT_PID
printf 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;\nSELECT pg_export_snapshot();\n' >&"${AXIS_SNAPSHOT[1]}"
read -r snapshot <&"${AXIS_SNAPSHOT[0]}"

psql -X -qAt -v ON_ERROR_STOP=1 -v snapshot="$snapshot" > "$scratch/manifest.json" <<'SQL'
begin isolation level repeatable read read only;
set transaction snapshot :'snapshot';
select jsonb_build_object(
  'format', 1,
  'created_at', now(),
  'postgres', current_setting('server_version'),
  'people', (select count(*) from public.people),
  'projects', (select count(*) from public.projects),
  'boards', (select count(*) from public.boards),
  'tasks', (select count(*) from public.tasks),
  'media', coalesce((select jsonb_agg(jsonb_build_object('key',object_key,'sha256',digest,'bytes',bytes)
    order by id) from public.images where state = 'ready' and deleted_at is null), '[]'),
  'schema_version', coalesce((
    select max(version) from supabase_migrations.schema_migrations
  ), '')
);
SQL

pg_dump --snapshot="$snapshot" --format=custom --compress=gzip:6 --no-owner \
  --schema=public --schema=axis_private --exclude-table-data=axis_private.request_counts \
  --file="$scratch/axis.dump"
printf 'ROLLBACK;\n\\q\n' >&"${AXIS_SNAPSHOT[1]}"
wait "$snapshot_pid"
pg_restore --list "$scratch/axis.dump" > "$scratch/toc.txt"
for required in people identities roles projects boards tasks; do
  if ! grep -Fq "TABLE DATA public $required " "$scratch/toc.txt"; then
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

jq -r '.media[] | [.key,.sha256] | @tsv' "$scratch/manifest.json" > "$scratch/media.tsv"
while IFS=$'\t' read -r object checksum; do
  [[ "$object" =~ ^media/[0-9a-f-]{36}/[0-9a-f]{64}\.webp$ && "$checksum" =~ ^[0-9a-f]{64}$ ]] || exit 1
  if aws --endpoint-url "$AXIS_R2_ENDPOINT" s3api head-object --bucket "$AXIS_BACKUP_BUCKET" \
    --key "media/$checksum.webp.age" >/dev/null 2>&1; then continue; fi
  : "${AXIS_MEDIA_BACKUP_ENDPOINT:?}" "${AXIS_MEDIA_BACKUP_BUCKET:?}"
  : "${AXIS_MEDIA_BACKUP_ACCESS_KEY_ID:?}" "${AXIS_MEDIA_BACKUP_SECRET_ACCESS_KEY:?}"
  AWS_ACCESS_KEY_ID="$AXIS_MEDIA_BACKUP_ACCESS_KEY_ID" AWS_SECRET_ACCESS_KEY="$AXIS_MEDIA_BACKUP_SECRET_ACCESS_KEY" \
    aws --endpoint-url "$AXIS_MEDIA_BACKUP_ENDPOINT" s3 cp "s3://$AXIS_MEDIA_BACKUP_BUCKET/$object" "$scratch/media.webp" --only-show-errors
  printf '%s  %s\n' "$checksum" "$scratch/media.webp" | sha256sum --status -c
  age -r "$AXIS_BACKUP_AGE_RECIPIENT" -o "$scratch/media.webp.age" "$scratch/media.webp"
  aws --endpoint-url "$AXIS_R2_ENDPOINT" s3 cp "$scratch/media.webp.age" \
    "s3://$AXIS_BACKUP_BUCKET/media/$checksum.webp.age" --only-show-errors
  aws --endpoint-url "$AXIS_R2_ENDPOINT" s3 cp "s3://$AXIS_BACKUP_BUCKET/media/$checksum.webp.age" \
    "$scratch/media-verified.age" --only-show-errors
  cmp -s "$scratch/media.webp.age" "$scratch/media-verified.age"
  rm -f "$scratch/media.webp" "$scratch/media.webp.age" "$scratch/media-verified.age"
done < "$scratch/media.tsv"

destination="s3://$AXIS_BACKUP_BUCKET/$name"
aws --endpoint-url "$AXIS_R2_ENDPOINT" s3 cp "$scratch/backup.tar.age" "$destination" --only-show-errors
aws --endpoint-url "$AXIS_R2_ENDPOINT" s3 cp "$destination" "$scratch/download.tar.age" --only-show-errors
cmp -s "$scratch/backup.tar.age" "$scratch/download.tar.age"
node scripts/call-job.mjs verify-backup
