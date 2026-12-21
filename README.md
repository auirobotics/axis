# Axis

Axis is the private operations workspace for the AUI Robotics Club. The planned production address is `axis.auirobotics.com`. The [approved version 1 specification](docs/SPEC.md) defines the release gates and permissions matrix. The [phase reports](docs/phases/) record what has been implemented and verified. See the [release status](docs/RELEASE.md) before provisioning the production environment.

## Develop locally

1. Use Node 22.13+ and the current Supabase CLI. Run `npm ci`.
2. Copy `.env.example` to `.env.local`. Start the local Supabase stack with `supabase start`, then run `supabase db reset`. Put the local URL and publishable key in `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
3. Put local Edge settings in a separate ignored environment file. Use `AXIS_SITE_URL=http://localhost:5173`, a random `AXIS_JOB_SECRET`, and a separate random `AXIS_RATE_LIMIT_KEY`. Run `supabase functions serve --env-file .env.edge.local`.
4. In an empty local database, as the database custodian, call `select public.bootstrap_axis('officer@example.invalid', 'Test Officer');`. Run `npm run dev` and request a sign-in link. Read the synthetic mail in the local mail-capture UI at `http://127.0.0.1:54324`. Open the link and confirm. The fixture file `supabase/seed.sql` is for policy tests and intentionally does not create usable login credentials.
5. Run `npm test`, `npm run build` and `npm run test:db`. The standalone policy suite requires PostgreSQL client and server tools on `PATH`, and uses Supabase-compatible Auth and Realtime test schemas. Run `deno check --no-config --lock=deno.lock --frozen --node-modules-dir=none supabase/functions/*/index.ts` with Deno 2 to verify the Edge Functions. Run real Auth, Data API and Realtime integration tests separately on an isolated Supabase stack.

## Deploy

Use club-owned accounts, two named custodians, MFA, an approved data region and a private GitHub repository. Check free-plan allowances against the release estimate in the specification. Complete the university review before using real personal data.

### Supabase

1. Create the club's dedicated project. Set Auth site URL to `https://axis.auirobotics.com` and restrict additional redirects to the exact `/auth/confirm` URL. Disable public signup, anonymous sign-in and unused identity providers. Use a 900-second OTP expiry and a 900-second JWT expiry. Keep Realtime public channels disabled.
2. Configure custom SMTP in Auth using the verified Resend sender. Set the Magic Link email to the repository's `supabase/templates/magic-link.html`. Keep the token hash in the fragment and keep Resend click tracking off. Check that following a link with an email scanner does not consume it.
3. Link the CLI to the club project, then run `supabase db push` without the seed. Set hosted function secrets from the documented placeholders in `.env.example` and run `supabase functions deploy`. Hosted Supabase supplies its URL and API keys. Keep service credentials in the Edge secret store.
4. Bootstrap the first officer once from the custodian SQL console. Invite the remaining officers through Club administration. Test each officer, Member, Advisor, revoked device and an uninvited address before sending real invitations.
5. Enable Postgres Vault, `pg_cron` and `pg_net`. Add vault secrets named `axis_jobs_url` (the exact Edge `/jobs` URL) and `axis_job_secret` (the same random signing secret as the Edge function). Run `scripts/install-dispatch.sql` as the database custodian. Inspect its one-minute schedule and verify an actual delivery with a test assignment.
6. Create a TLS-only, restricted, read-only database backup role with SELECT on the application tables and migration-version inventory and enough RLS bypass to read every application row. Grant access to the application schemas only. Store the direct or session-pooler connection URL without query parameters and the approved server CA in the GitHub `operations` environment. Test backup and restore before production rollout.

### Netlify and Cloudflare DNS

Set the Netlify build command to `npm run build` and publish `dist`. Configure Node 22 and set only the browser Supabase URL and publishable key in the Vite environment. Keep preview deployments isolated from production. Verify the selected plan can deploy a private organization repository. Protect the approved default branch and publish only reviewed commits. The included Netlify configuration supplies the history fallback, app headers and asset caching.

Add the custom domain to Netlify. In Cloudflare add a DNS-only CNAME for `axis` pointing to the exact Netlify hostname assigned to this site. Leave the public website and apex routing in place. Verify TLS, the standalone app entry point and a direct link to a protected route.

### Cloudflare R2 and GitHub Actions

Create separate private buckets for media and encrypted backups. Set the backup prefix to expire after 30 daily recovery points. Do not enable public development URLs. Configure the backup workflow environment with the R2 S3 endpoint, backup bucket, scoped key, PostgreSQL connection URL and CA, age public recipient, Edge functions base URL and job signing secret. Keep the age private identity in the offline club recovery kit. The exact `operations` environment entries, the fail-closed preflight and the validation checks are listed in the [admin guide](docs/ADMIN.md#github-operations-environment). Run the manual backup workflow and confirm read-back and isolated restore. Check scheduled runs and failure notifications from an independent club account.

Copy immutable media to the recovery bucket under the SHA-256 name from the encrypted database manifest. Configure read-only Axis media credentials in GitHub Actions using the `AXIS_MEDIA_BACKUP_*` entries. Allow `PUT` from the exact Axis origin on the media bucket and allow the signed content type and checksum headers. Set staging objects to expire after one day. Set the application media endpoint and credentials separately in Supabase Edge. Keep both buckets private.

### Recruitment and journal publishing

Configure a Cloudflare Turnstile widget for `axis.auirobotics.com`. Put the public widget key and university-approved privacy notice in the frontend environment. Set the distinct challenge secret and approved notice revision in Edge. Set the verified room-booking address in the frontend. Without those inputs Axis disables live intake and still permits copying a room-booking draft.

Install a club-owned GitHub App on `auirobotics/aui-robotics-website` only. Grant the App Contents and Pull requests write and Metadata/check read. Store the App ID, installation ID and PKCS#8 private key in Edge. Verify the latest target commit in an isolated checkout with `npm ci`, `npm run content:check`, `npm test` and `npm run build`, then verify the approved fixture's exact slug in the built result. Record that commit in `AXIS_WEBSITE_VALIDATED_SHA`. A reviewed Axis entry creates a website branch and pull request with Board-controlled approval. The existing website's review and deployment processes handle merging and publishing.

### Resend and Cloudflare mail records

Verify the club sending domain in Resend. Copy the exact regional records it provides to Cloudflare. At the return-path host, normally `send`, publish the provider's MX and a single SPF TXT record. Publish the provider's DKIM TXT record at its exact selector under `_domainkey`. Preserve the existing DMARC policy, and only add a report address after the club has provisioned it. Leave the apex inbound mail records alone. Test alignment using received headers.

Configure the signed Resend webhook for bounces and complaints on `/functions/v1/mail-webhook`, with `RESEND_WEBHOOK_SECRET` stored only in Edge. Check hard-bounce suppression and the resend/reconciliation procedure with synthetic addresses.

## Operate and hand over

- [Admin guide](docs/ADMIN.md)
- [New Board handover guide](docs/HANDOVER.md)
- [Brand compliance record](docs/BRAND.md)
- [UI style guide](docs/UI_STYLE_GUIDE.md)
