# Phase 1 — Members, projects and tasks

## Built

Added versioned migrations and synthetic seed data for invited identities, role-scoped reads, device expiry, project rosters, boards, checklist items, assignment, labels, time and credit, inbox, audit and trash. Implemented private board invalidation, scanner-safe email confirmation, sign-in requests, admin roles, core project and task screens, dashboard, personal settings and jobs for delivery, digest, health and encrypted database backup.

## Verified

The isolated PostgreSQL suite applies the migration history and exercises anonymous, Board, lead, Member, nonparticipant, Advisor, sponsor and Alumni comparisons. Cases include cross-project writes, WIP refusals, archived or revoked data controls, consent column isolation, email normalization, mention deduplication and task completion/credit. The Node suite covers due-date grouping, Casablanca clock differences and safe Markdown URLs. The TypeScript and Vite production build passes.

## Deviations and release gaps

- DEVIATION — The dashboard reference file was unavailable when the phase was implemented. The dashboard follows the specification and official club palette, type and artwork.
- DEVIATION — The club website's 180 px Apple touch image is copied unchanged. A large approved stacked source and OS/browser brand approval are needed for a complete installable icon package.
- Phase 1 is a development checkpoint. Real SMTP delivery, webhook capture, Realtime on two clients, provider backup upload and authenticated restore are unverified. The SQL suite exercises policies under PostgreSQL roles and a test harness for provider namespaces. It does not replace the Supabase Data API suite.
- The full per-policy matrix, concurrency stress, screen-reader and mobile acceptance, restore rehearsal, managed erasure, project image workflow, and complete editing and lifecycle coverage remain open.
