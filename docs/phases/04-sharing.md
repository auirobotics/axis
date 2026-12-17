# Phase 4 — Journal, sponsor pages and reports

## Built

Added build-log drafts, frozen checksums, Board review, consent checks before preparing public Git objects, and a GitHub App flow for a website pull request. Added versioned sponsor pages with explicit company grants, live consent checks and a separate sponsor shell. Added contribution periods, a Board-only financial PDF and a second export containing approved progress with no financial fields.

## Verified

The local permission tests exercised stale journal approvals, Lead and Member denials, sponsor separation by company and slug, inaccessible base records, both report denials and immediate consent and grant withdrawal. The Node tests exercise the publication format, image paths, safe links and media size parsing. All eight Edge Function entry points passed Deno type-checking. A synthetic build log passed the public website's original validator, test suite and production build at `59603b79cc94b60e3e11ae9e912836a842f4c927`. The exact `blog/axis-private-fixture` link appeared in built HTML. The fixture stayed in a scratch checkout. The PDF Edge handler generated and rendered both variants with synthetic source records. The financial example reconciled to MAD 232.50, the sponsor summary contained no financial fields, and a synthetic sponsor caller was denied both endpoints.

## Deviations and release gaps

- DEVIATION — Axis keeps the publication gate pinned to the verified website commit. The Edge Function applies the site's video rules and additional strict checks. The end-to-end verification of the complete site validator is a private checkout and build. A moved destination requires a new compatibility review.
- These tests used synthetic data. The GitHub App installation, a controlled live pull request, website CI and deployment callbacks, public photo removal, production PDF rendering, photo inclusion and reconciliation using posted sponsor expenses, and a Board handover with club accounts remain unverified.
- The complete sponsor preview and asset selection workflow, full publication revision diff, consent evidence lifecycle, and contribution drill-down still need release work.
