# Axis admin guide

## Start and monitor

Use the repository setup guide to configure the club-owned providers. Register the service IDs, data region, owners, quotas and recovery method in the restricted club records. Use synthetic data for staging, enforce the Board permissions matrix, and confirm authority before provisioning real accounts.

Check Club administration for invite delivery, job freshness and the activity log. Check the GitHub workflows independently because a paused Supabase instance will not report its own outage. Verify recovery credentials, quotas and warnings monthly. Enable GitHub Actions notifications for both maintainers. Failed or uncertain Resend deliveries need provider reconciliation before retrying.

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
