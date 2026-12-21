# Axis admin guide

## Start and monitor

Use the repository setup guide to configure the club-owned providers. Register the service IDs, data region, owners, quotas and recovery method in the restricted club records. Use synthetic data for staging, enforce the Board permissions matrix, and confirm authority before provisioning real accounts.

Check Club administration for invite delivery, job freshness and the activity log. Check the GitHub workflows independently because a paused Supabase instance will not report its own outage. Verify recovery credentials, quotas and warnings monthly. Enable GitHub Actions notifications for both maintainers. Failed or uncertain Resend deliveries need provider reconciliation before retrying.

## GitHub operations environment

The nightly backup (`nightly.yml`) and the health and digest job (`daily.yml`) run only on the default branch and read their configuration from the GitHub environment named exactly `operations`. Create it under Settings → Environments, restrict its deployment branches to the default branch and add these entries. Store variables as environment variables and secrets as environment secrets, not as repository-level entries, and never paste values into issues, logs or this repository.

| Name | Kind | Used by | Content |
| --- | --- | --- | --- |
| `AXIS_DATABASE_URL` | secret | nightly | Backup role connection URL without query parameters |
| `AXIS_DATABASE_CA` | secret | nightly | PEM of the approved database server CA |
| `AXIS_R2_ENDPOINT` | variable | nightly | R2 S3 API endpoint for the backup bucket |
| `AXIS_BACKUP_BUCKET` | variable | nightly | Private backup bucket name |
| `AXIS_BACKUP_ACCESS_KEY_ID` | secret | nightly | Backup bucket scoped key ID |
| `AXIS_BACKUP_SECRET_ACCESS_KEY` | secret | nightly | Backup bucket scoped secret key |
| `AXIS_BACKUP_AGE_RECIPIENT` | variable | nightly | age public recipient (`age1…`); the identity stays offline |
| `AXIS_MEDIA_BACKUP_ENDPOINT` | variable | nightly | R2 S3 API endpoint for the media bucket |
| `AXIS_MEDIA_BACKUP_BUCKET` | variable | nightly | Media bucket name |
| `AXIS_MEDIA_BACKUP_ACCESS_KEY_ID` | secret | nightly | Read-only media key ID |
| `AXIS_MEDIA_BACKUP_SECRET_ACCESS_KEY` | secret | nightly | Read-only media secret key |
| `AXIS_FUNCTION_URL` | variable | nightly, daily | Edge functions base URL; jobs call `<base>/jobs` |
| `AXIS_JOB_SECRET` | secret | nightly, daily | Job signing secret, identical to the Edge `AXIS_JOB_SECRET` |

Each job first runs `scripts/ops-preflight.sh`, which fails the run and names every missing or blank entry (names only, never values) before tooling installation or any database, storage or Axis job call. All media entries are required even when every media object is already copied, so an incomplete environment cannot pass. The preflight checks presence only: a wrong URL, key or CA still fails later in the run, not at preflight. To test the preflight locally with synthetic values, run `node --test scripts/*.test.mjs`.

The nightly job runs on `ubuntu-24.04` and installs PostgreSQL 17 client tools from the official PGDG apt repository with `scripts/install-backup-tools.sh`. That script takes the repository key from Ubuntu's `postgresql-common` package, checks fingerprint `B97B 0AFC AA1A 47F0 44F2 44A0 7FCC 7D46 ACCC 4CF8`, pins the source with `Signed-By`, and fails unless `psql`, `pg_dump` and `pg_restore` report version 17 and `age`, `aws` and `jq` run. The database server major version must not be newer than 17.

## Validate backups and health

A green workflow is evidence, not assurance. Confirm each of the following yourself:

- **The run happened.** In the Actions tab, open the latest scheduled run of each workflow and check its date, the default branch and the `operations` environment. A run shown as *skipped* did not execute. GitHub disables schedules in repositories with no activity for 60 days, so check from an independent club account that recent scheduled runs exist and that failure notifications arrive.
- **Nightly backup.** A successful run means the preflight passed, the dump listed the required tables, media objects not yet in the backup bucket were checksum-verified, encrypted, copied and read back (media already present under `media/<sha256>.webp.age` is skipped after a successful existence check, without re-reading or re-verifying its bytes), the encrypted archive read back byte-identical from R2, and `verify-backup` recorded the backup in Axis. It does not prove the archive can be decrypted or restored. In R2, check a new object under `db/` with the run's UTC timestamp and a plausible size. *Last verified backup* in Club administration should match the run. It only records that the workflow reached its final step.
- **Restore drill.** Only a restore proves a backup. At least monthly and after schema changes, follow the restore procedure below with a recent archive in a disposable project, using the offline identity. Compare the restored counts to `manifest.json`. Download the encrypted media named in the manifest, decrypt each object and check its SHA-256 against the manifest entry, because nightly runs never re-verify media that already exists. Record the result, elapsed time and archive name.
- **Health and digest.** A successful run means `/jobs` accepted the signed request, `axis_health` reported the Board ready and the digest queue ran. Any non-2xx response fails the run, and digest is not attempted after a failed health check. It does not prove mail delivery. Confirm deliveries and bounces in Club administration and Resend. Because a paused Supabase instance cannot report its own outage, treat a missing or failed run as an incident.
- **After any change** to the environment, keys or CA, run both workflows manually with *Run workflow* on the default branch and check the steps above before relying on the schedule.

## Back up and restore

The night job uses verified database TLS, a private working directory, an encrypted archive and an integrity check after download. The encrypted bundle contains a schema/data dump and a manifest of expected application rows. Preserve the settings inventory and recovery material separately. Use a 30-day daily backup retention policy and keep an independently controlled encrypted recovery copy.

1. Declare the incident and have two custodians suspend writes, mail and publication jobs.
2. Select a healthy point and download the encrypted backup using a scoped credential.
3. Decrypt with the offline recipient identity into a restricted workspace. Verify `SHA256SUMS` and inspect the dump with `pg_restore --list`.
4. Restore into a disposable compatible Supabase project with external access, mail and scheduled jobs disabled. Supply the required Auth, Realtime, extension and role prerequisites before restoring the two application schemas. Keep the source unchanged. Compare restored counts and invariants to the source manifest.
5. Reapply the external erasure ledger, revoke restored application devices and invitations, discard stale outbound mail, and reconcile stored identity IDs with newly verified Auth accounts. Restore media from verified immutable copies. Do not restore old provider sessions or recovery secrets.
6. Replay negative permissions cases and sign in as a test officer, member and advisor. Inspect archived tasks, financial and loan totals when available, then verify a real backup, mail and export in the isolated system.
7. Record elapsed time and exceptions. After two custodian sign-offs, update endpoint configuration, redeploy, smoke-test desktop and phone, enable jobs and re-invite real users in controlled groups.

## Privacy operations

Verify consent provenance and identify the applicable retention rules before real collection. Account departure revokes access and preserves attribution as required. Verified erasure uses the university-approved process and an encrypted independent erasure ledger. Keep backup copies outside general access and remove the corresponding identifiers before reopening a restored system.

The full operational contract, mail DNS matrix, retention windows and target recovery objectives are in [the specification](SPEC.md).
