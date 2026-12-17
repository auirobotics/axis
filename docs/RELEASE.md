# Axis v1 release status

The implementation is a development branch with code in each of the approved phases. Keep the production rollout gated by the acceptance conditions in [the specification](SPEC.md).

## Local evidence

- PostgreSQL replays all migrations and runs four phase suites against synthetic fixtures. It checks authorization boundaries, consent, retry behavior, purchase reconciliation and isolation across sponsors.
- Concurrent PostgreSQL clients cover a race for the final unit and competing commitments against one allocation. A separate disposable database checks dump and restore counts and denies unbound access after restore.
- The Node suites and production bundle pass. Deno checks all eight Edge Function entry points. The website's pinned validator, tests and build accept a synthetic journal export and render the exact slug in built HTML. Both synthetic PDF variants rendered, the financial total reconciled and the external summary omitted money.
- Synthetic browser tests exercised the responsive dashboard and My tasks in Chromium at 320, 390, 768 and 1440 px in both themes, and the mobile sign-in keyboard sequence.

## Open implementation and acceptance

| Area | Remaining work |
|---|---|
| Members and administration | Complete verified subject-access handling and erasure with the independent ledger, account and email change, role and profile administration, offboarding and complete lifecycle recovery. |
| Boards and projects | Full field editing and ordering, archive rules for dependent loans and purchases, full audit and trash/purge coverage, live two-client collaboration and exact performance gates. |
| Events and pipelines | Verify Outlook and mail-handler behavior, approved recruitment copy and room address, complete operations editing and recovery, and supplier-independent mail reconciliation. |
| Finance and inventory | Full allocation and source lifecycle, stock and approval stress tests, approved receipt upload and readability, hosted media encryption and recovery confirmation. |
| Publishing and sponsors | Full review diff and sponsor preview, consent evidence lifecycle and external withdrawal, authorized App test against the real website, deployment-status integration and generated report verification. |
| Release verification | Entire role/action matrix through real Supabase Auth, PostgREST and Realtime, deployed Netlify/Cloudflare/Turnstile/Resend/R2 paths, actual restore and club handover, supported real devices, screen readers, quota/load checks and final brand sign-off. |

The README, admin and handover guides define the configuration steps and owners' checks. No public website content or production configuration was changed by this implementation.
