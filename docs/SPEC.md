# Axis | AUI Robotics Club

**Version 1 · Product specification and high-level architecture · 15 December 2026 · For Board review**

Private operations for Al Akhawayn University, Ifrane. This is a design contract, not a deployment. Requirements come from the club brief. **ASSUMPTION** identifies proposed decisions or estimates that the Board can correct. Test cases describe required behaviour, not results from an existing app.

## 1. Name and subdomain proposal

| Name | Proposed address | Why it fits |
|---|---|---|
| **Axis** | **axis.auirobotics.com** | A robot moves around an axis. One short name works for both engineering and club operations. |
| Servo | servo.auirobotics.com | A familiar part of a control system. |
| Atlas | atlas.auirobotics.com | Easy to say, but close to Atlas Pulse. |
| Delta | delta.auirobotics.com | A robotics mechanism and a symbol for change. |
| Module | module.auirobotics.com | Familiar in English and French, though less distinctive. |

**ASSUMPTION A1:** Choose **Axis**, pronounced as the word in each language. Reserve `axis.auirobotics.com` after DNS review. Use ordinary type for the product name, never a substitute club logo. The address is proposed, not provisioned.

## 2. Problem, goals and five success criteria

A club growing from 35 to a projected 100–200 members needs a record of engineering work that survives annual leadership changes. The same team must coordinate campus events, follow up with about 50 companies and explain where funds went. A shared task board alone cannot safely separate those audiences.

Axis should answer three questions quickly: **What do I need to do? What is holding up this project? What can we safely show a sponsor?** Support Atlas Pulse and the Quadruped Rescue Robot now, then additional lab teams without duplicating accounts or budgets. Preserve useful work when students leave.

**ASSUMPTION A2:** These are release and adoption targets, not claims about current performance. Measure in club time, using aggregate counts, not tracking pixels. Record a zero denominator as not measured.

| # | Target | Measurement |
|---|---|---|
| 1 | At least 80% weekly participation by week 8 | Distinct active internal members who opened My tasks or a board in the last 7 days / active members invited at least 7 days ago. |
| 2 | At least 90% actionable work by week 6 | Weekly snapshot of open In progress and Review cards with both owner and due date / all such cards on active projects. |
| 3 | No missed follow-ups without a visible warning | For 30 consecutive days after import, every due open company appears in the Board queue by 09:00 local, including failed emails. |
| 4 | 100% traceable purchases | Monthly reconciliation after finance launch: every posted purchase resolves to one receipt, project and funding source and appears exactly once in totals. |
| 5 | Independent handover in under 2 hours | Before each transition a successor without help from the outgoing President restores a test snapshot, revokes a test account and produces a reconciled PDF. Record time and exceptions. |

## 3. Version 1 non-goals

No replacement of the [public website](https://auirobotics.com), new CMS, direct main writes, public roadmap, public member directory, multi-club tenancy or startup marketplace. No passwords, self-registration, Microsoft login, Graph, Power Automate, inbox sync, Teams or WhatsApp integration. No sprints, points, payroll, payment processing, automated sponsor outreach, CAD hosting, video upload, arbitrary documents, native apps, push notifications or offline editing. A recruitment submission is not an account. GitHub links are not issue synchronisation.

## 4. Roles and permissions

President, Vice President, Treasurer and Secretary have **identical** Board rights. Titles do not limit approval. Roles add within the internal audience. **ASSUMPTION A3:** Each lead also has Member rights; lead overrides apply only to led projects. Advisor alone is read-only on projects and the safe calendar. A sponsor identity is isolated from all internal roles, even if the same person needs both contexts. Require a separate invited address. Alumni, expired sessions and revoked grants override allows. Public applicants can only submit the form.

Each cell lists allowed actions: **V** view, **C** create, **E** edit or move, **D** delete to trash, **A** approve/reject. **All** = VCEDA. `–` means none. Unlisted actions are denied, including approval where no approval exists. `own` = self or authored record as specified; `team` = joined project; `led` = led project; `given` = directly assigned; `safe` = reduced fields; `shared` = explicit live grant. Board can administer every module, but cannot forge consent, rewrite audit history or bypass financial corrections. Derived screens have no independent write rights.

| Module / object | Board | Lead | Member | Advisor | Sponsor | Alumni |
|---|---|---|---|---|---|---|
| 1 Directory / profile | VCED | V safe, E own | V safe, E own | V project names of people only | V shared consented card only | – |
| 1 Phone, roles, invitations, status | VCED | – | – | – | – | – |
| 1 Personal settings, export, consent | VCE own | VCE own | VCE own | VCE own | – | – |
| 2 Project records / settings | VCED | V all, E led | V summary | V | – | – |
| 2 Roster, links, milestones | VCED | V all, CED led | V safe | V safe | – | – |
| 3 Project board and columns | VCED | V all, CED led | V | V | – | – |
| 3 Project cards and checklist | VCED | V all, CED led, CE team | V all, CE team | V | – | – |
| 3 Comments / linked attachments | VCED | V all, C team, ED own on team or any led | V all, C team, ED own on team | V | – | – |
| 3 Private Club board / cards | VCED | – | – | – | – | – |
| 3 Event board / columns | VCED | – | – | – | – | – |
| 3 Event cards | VCED | V E given safe, C comment | V E given safe, C comment | – | – | – |
| 4 My tasks | V own, E via card | V own, E via card | V own, E via card | – | – | – |
| 5 Inbox / preferences | VED own | VED own | VED own | VED own | – | – |
| 6 Events, templates, history, invitations | All | – | – | – | – | – |
| 6 Calendar projection | V | V given | V given | V safe | – | – |
| 7 Companies, contacts, import, history | VCED | – | – | – | – | – |
| 8 Sponsor pages, grants, selection | All | – | – | – | V shared | – |
| 9 Catalogue / stock | VCED | V safe | V safe | – | – | – |
| 9 Loans | VCE | VCE own | VCE own | – | – | – |
| 10 Purchase requests | All | VC own, ED own pending | VC own, ED own pending | – | – | – |
| 10 Budgets, sources, expenses, receipts | VCED via reversal | – | – | – | – | – |
| 11 Meetings / decisions | VCED | V attendee | V attendee | V attendee | – | – |
| 11 Board-only minutes, conversion | VCED | – | – | – | – | – |
| 12 Applications / decisions | All | – | – | – | – | – |
| 13 Journal drafts / approval / PR | All | VCED led draft, V led submitted | – | – | – | – |
| 14 Contribution summaries | V all | V own | V own | – | – | – |
| 14 Financial PDF | VC | – | – | – | – | – |
| Audit / trash / restore | V audit, VE trash | – | – | – | – | – |

**ASSUMPTION A4:** Board creates and retires project containers and appoints leads. Leads fully manage their contents but cannot invite new accounts or promote themselves. Members may create and edit team cards but not delete them. Only the Board manages events. Given event cards expose title, instructions, date, own assignment, checklist, comments meant for that card and a status control, never sibling tasks, budgets or private planning. Meeting access requires an active internal attendee and non-private minutes. An advisor's read-only rule applies to shared work, not personal settings. Self-service features sit outside Club.

## 5. User stories and acceptance checks

**ASSUMPTION A5:** Use `Africa/Casablanca`, Monday through Sunday, local calendar dates for due dates and UTC instants for appointments. Treat proposed thresholds, workflow details, error handling and examples below as acceptance defaults. Use synthetic fixtures, never production personal data.

### 5.1 Members and entry

As a Board member I want to invite and retire people so that membership controls access without erasing credit. As a member I want to correct and export my data so that I decide what is shared.

- **M1.1** Invite a new address twice with different casing. One pending identity exists. An uninvited address gets the same generic response but no email, account or session. A consumed or expired link cannot be replayed. A second device must sign in independently. At 30 days the first device loses read and write access even with a refreshed token.
- **M1.2** Save name, email, optional Board-only phone, major, graduation year, team (Mechanical, Electronics, Software, Design, Outreach), skills, projects, roles, Active/Alumni and join date. Member edits academic data, name, skills and consent, never status, team assignment, email binding or authority. Verify another member's API response omits phone and email.
- **M1.3** Assign Board plus lead. Removing Board immediately denies Club while retaining led work. Alumni cannot sign in. Past work retains the name unless erased. Download own data without third-party records; verify the departure workflow in §9.

### 5.2 Projects

As a lead I want one home for the build so that contributors find current milestones, files and people.

- **M2.1** Create a name, unique lowercase kebab slug, description, lead, members, cover and dated milestones. Accept exactly Active, Completed, Upcoming, Paused. Reject duplicate slugs, missing lead and invalid dates. Create one board atomically.
- **M2.2** Add and remove an active member, change milestone order and completion, attach GitHub, CAD and OneDrive HTTPS links. Reject unsafe schemes. A lead of another project sees no settings and cannot write by changing an ID. Do not grant access to linked systems automatically.
- **M2.3** A zero-milestone project displays “No milestones yet”, not 0% or 100%. Completed and archived are independent. Archive stops new edits without inventing a website status.

### 5.3 Kanban

As a contributor I want to move and explain work in real time so that teammates know who is blocked and why.

- **M3.1** Create a project and event; each gets exactly one board. Exactly one private Club board exists. All start Backlog → To do → In progress → Review → Done. A lead can rename, add, reorder and set a positive work-in-progress (WIP) limit only on led boards. Require moving cards out before removing a column. Preserve one semantic completion column through renames.
- **M3.2** Round-trip title, Markdown description, multiple eligible assignees, date, Low / Medium / High / Urgent, Mechanical / Electronics / Software / Design / Admin / Outreach and custom labels, ordered checklist, comments with eligible @mentions, HTTPS attachment links, GitHub issue/PR, blocked reason and optional per-person time. Reject blank title, blocked without reason, negative time and binary attachments. Unblocking clears the visible reason.
- **M3.3** Drag, keyboard Move and touch menu all commit the same ordered move. Another authorised open client sees it without reload. A full column refuses another card, including concurrent moves, but permits reordering within it. Show the limit and leave the card in place.
- **M3.4** Combine assignee, label, due and priority filters. List and board return identical IDs. A nonparticipant and an advisor can read but not move project cards. An event helper cannot list the board or infer hidden columns. Copy link preserves the item, not access.

### 5.4 My tasks

As a member I want one dated list so that I can plan my next session without switching boards.

- **M4.1** Load open assigned project and event cards plus authorised Club cards for Board. Group each exactly once: dates before today → Overdue; today → Today; tomorrow through Sunday → This week; everything else → Later, with undated last and marked “No date”. Test Sunday, Monday, local midnight and clock changes.
- **M4.2** Sort by date then descending priority then stable ID. Completing, unassigning or losing access removes a card on refresh and live invalidation. Reopening restores eligible assignments. Unassigned items remain on boards only.

### 5.5 Notifications

As a member I want timely prompts without duplicate mail so that I can act from a link.

- **M5.1** For each §8 trigger, replay the same event. Produce at most one inbox entry and one delivery per eligible recipient and channel. Mark read, unread and dismiss. A copied URL opened by a different person rechecks access.
- **M5.2** Opt out before the digest runs. Immediate transactional mail continues but no digest sends. No items means no digest. Revocation after enqueue suppresses delivery and hides stale previews. A bounce is visible to Board without exposing message content.

### 5.6 Events

As a Board organiser I want a repeatable event plan so that campus approvals and the follow-up report are not missed.

- **M6.1** Save title, date, start/end time, room, organiser, audience, expected attendance, MAD budget and Idea / Planning / Approved / Done / Cancelled. Reject negative counts and end before start. Approval records actor and time. Advisors see approved calendar details, never budget or notes.
- **M6.2** Create one card per ordered template step: submit the AUI pre-event form; book the room; get approval; plan the budget; make and post the poster; register attendees; run the event; take attendance; collect photos with consent; write the post-event report. Editing the template changes future events only. Retry creation without duplicates.
- **M6.3** Assign a helper. They can update only their assigned card's checklist, blocked state, comments and progress. Open an `.ics` in Outlook, verify room and local time, then reschedule with the same UID and incremented sequence. Generate a cancellation update. Open the room-booking draft with recipient, subject, time, room and attendance prefilled; no automatic send. Provide copy fallback if Outlook is not the mail handler.
- **M6.4** Search past and cancelled events by title, organiser, room, status and date range. Open the original plan, attendance count, consented photos and report link. Cancellation stops reminders but preserves history.

### 5.7 Sponsor pipeline

As a Board member I want to import prospects and record the next conversation so that outreach survives a change in officers.

- **M7.1** Import a 50-row UTF-8 CSV with mapped headers. Preview valid rows, duplicate candidates and numbered errors before commit. Reject malformed email, invalid currency, ambiguous matches and spreadsheet formulas in text. Reimporting the same file creates no duplicates. Require explicit merge for a matching company or email. No outreach is sent.
- **M7.2** Move companies through To contact → Emailed → Replied → Meeting → Negotiating → Signed or Declined. Signed and Declined are alternatives. Save sector, contact name/email, package, MAD amount, owner, next follow-up, notes and manually logged inbound/outbound mail with date, subject and summary. Reopening requires a new follow-up.
- **M7.3** Show package floors Platinum MAD 45,000, Gold MAD 25,000 and Silver MAD 7,000. Reject a lower offer for that named tier; allow in-kind with description and custom with explanation. A signed offer is not a received payment. Test due and overdue reminders and terminal-stage suppression.

### 5.8 Sponsor pages

As a sponsor contact I want a short progress page so that I can see what the club has approved for my organisation.

- **M8.1** Board selects funded projects, logo, approved progress counts, photos and journal excerpts, previews as the contact and publishes an immutable revision. Show done / total and a text alternative for progress. A second sponsor cannot retrieve the page, asset, grants or project records by ID.
- **M8.2** Only explicitly invited contacts with a live grant can open it. Return no money, contacts, raw project descriptions, tasks, other sponsors, comments, private URLs or unapproved names. Review text, linked destinations and images for indirect disclosures. Reject a share without photo consent and all identifiable subjects' permissions. Only explicitly selected consenting profiles appear, name and contribution only.
- **M8.3** Withdrawing consent removes affected material from current and earlier views without waiting for republish. Revocation blocks new reads and asset requests. A newly completed milestone changes the internal preview, not the approved page until refreshed by Board.

### 5.9 Lab inventory

As a member I want to borrow and return equipment so that others know what is available.

- **M9.1** Board records name, category, quantity, location, photo, borrowable flag and low-stock threshold. Starting quantity posts an opening movement. Available = on hand less outstanding loans. Two simultaneous requests for the last unit yield one loan. Consumables cannot be borrowed.
- **M9.2** Record borrower, quantity, checkout time, due back and return time. A repeated return has no second effect. Only the borrower and Board see loan identity. Overdue notices stop on return. Alert once on crossing to at or below threshold; rearm after recovery.
- **M9.3** Post a purchased quantity twice with the same transaction key; stock increases once. Reject adjustments below outstanding loans and deletion with open loans.

### 5.10 Budget and purchase requests

As a member I want an approval before spending. As Treasurer I want spending tied to a funding source so that I can reconcile reports.

- **M10.1** Submit item, HTTPS link, positive MAD amount, joined project and reason. Only requester and Board see the request. Any Board officer can approve or reject once with a required comment. Requester sees decision and comment, not allocations, source or receipt.
- **M10.2** Approval reserves funds against a chosen project/source allocation. Buying requires actual amount, date and readable image receipt. Replace reservation with one expense and optional stock addition atomically. Block buying a rejected request. Recheck overspend at approval and purchase. Repeated confirmation cannot double-charge.
- **M10.3** Filter by project, sponsor, AUI funds, other and date range. Show allocated, committed, spent and available = allocated − open commitments − net expenses. Aggregate in MAD centimes, display two decimals. A reversal nets to zero without removing history. Event budgets are planning values, not a second expense. In-kind contributions are separate from cash.

### 5.11 Meetings

As Secretary I want decisions linked to actual work so that an action item has an owner after a meeting.

- **M11.1** Save date, agenda, attendees, per-person attendance, Markdown minutes, decisions and visibility. Only Board sees Board-only records even if another attendee is listed. Otherwise named attendees can read. Removing attendance access invalidates direct links.
- **M11.2** Convert an action once to a real task with assignees, due date and destination. Repeated clicks return the same task. For restricted minutes default to Club; require a separately reviewed neutral title and instructions before sending to a wider project. Never copy private minutes, meeting links or attendee lists into a wider board.

### 5.12 Recruitment

As an applicant I want to apply without a login so that the Board can review my interest without giving me internal access.

- **M12.1** Public form accepts name, email, academic information, team interest, skills and privacy acknowledgement. Verify challenge server-side, rate limit and deduplicate. Invalid challenge creates nothing. A duplicate gets the same neutral response. Anonymous callers cannot read applications or choose role/status.
- **M12.2** Board moves New → Reviewed → Interview → Accepted or Rejected. One acceptance creates or links exactly one profile and pending Member invitation, even after retry or mail failure. An existing active identity is not overwritten or demoted. Rejection never sends an invitation. Require Board review before reactivating Alumni.

### 5.13 Publish to the website journal

As a lead I want to submit a build log for review so that the Board can publish it without exposing private work.

- **M13.1** Author a title, summary (1–320 characters), Markdown body, photos with alt text and linked published project. Reject HTML, blank body, invalid dates, unknown draft projects, duplicate slugs and unsafe media. Use the current site validator. Standalone `[video: Title](https://supported-url)` must resolve through the site's YouTube, OneDrive or SharePoint rules. Check viewer permissions and captions. Do not upload videos.
- **M13.2** Freeze a revision and media hashes on submission. A Board approval covers only that revision. Changes invalidate it. Review publication consent **before the first public Git object**. Copy only approved re-encoded images into `public/uploads/<slug>/` and reference `/uploads/<slug>/<file>.webp` in the body. No signed URLs, HTML, internal IDs or extra keys.
- **M13.3** Create a uniquely named branch and PR against `main` in `auirobotics/aui-robotics-website`. No direct commit, merge or deploy. Verify the exact slug appears in the built content, not just a green build. Record PR URL, CI result, merge and deployment separately. See §9 for retries.

**Approved compatibility correction:** The requested `content/blog/<slug>.md` is ignored by the unchanged [website loader at 59603b7](https://github.com/auirobotics/aui-robotics-website/blob/59603b7/scripts/content-loader.mjs). Write **`content/posts/<slug>.md`** instead. Public URL remains `https://auirobotics.com/#blog/<slug>`. Recheck [template](https://github.com/auirobotics/aui-robotics-website/blob/59603b7/content/_templates/post.md) and [media parser](https://github.com/auirobotics/aui-robotics-website/blob/59603b7/src/lib/media.js) against target HEAD. YAML uses a hyphen for a list, not a typographic bullet. Shape only, replace placeholders and safely quote scalars:

```yaml
---
title: <title>
date: 'YYYY-MM-DD'
author: <approved byline>
summary: <summary>
project: <project-slug>
tags:
  - Build log
draft: false
---
```

### 5.14 Contributions and sponsor reports

As a Board officer I want defensible contribution counts and a one-click sponsor report so that certificates and updates can be checked against source records.

- **M14.1** Select member and period. Count distinct completed tasks credited to assignees at final completion, minutes logged by that person divided by 60, distinct Done events with a completed credited helper task, and distinct projects joined during the period including overlapping memberships. Reopening removes completion credit until reclosed; repeated moves do not multiply counts. Show source drill-down only where still authorised. Missing time is “Not logged”, not an assertion of zero effort.
- **M14.2** One click generates a Board-only PDF for one sponsor and period: project, what was funded, approved progress as of report date, consented photos, dated net expenses and MAD total. Reconcile with §5.10; no unrelated sponsor, private receipt URL or personal contacts. Show explicit empty sections. Recheck rights and consent at generation; do not cache a permanent file.
- **M14.3** The financial PDF is never on a sponsor page or automatically mailed. For external sharing generate a separate no-money summary with approved page content only. Test that a sponsor token cannot call either internal reporting endpoint.

## 6. Data model and database policies

**ASSUMPTION A6:** One club, one database. This is the complete proposed application table inventory. Supabase manages its own Auth and Realtime schemas. Reference `auth.users.id` and `auth.sessions.id` only inside trusted identity checks. Do not expose those schemas. No stored My tasks, calendar, statistics, available quantity or balance copies. Compute them with invoker-rights queries, except explicitly narrowed projections described below.

**Dictionary:** Every row below includes `id:uuid` primary key, `created_at:instant`, `updated_at:instant`, `version:int` initially 1. `T` adds `deleted_at:instant?`, `deleted_by:→people?`, `purge_at:instant?` (30 days after removal). All other fields are required unless suffixed `?`. `→table` = UUID foreign key to its id. `instant` = timestamptz; `day` = date; `int` = integer; `money` = bigint MAD centimes; `flag` = boolean; `str` = text; `set` = text array; `url` = HTTPS text; `enum` = checked text with values in corresponding story or inline. `hash` = SHA-256 digest bytes. `json` = JSONB validated against the stated fields. `rank` = bigint order key, tie-break by ID. An empty set is allowed. Default consent false. For polymorphic references, validate type, target existence and parent scope on every write. No executable or permission-bearing JSON.

**Policy key:** B = any active Board; L = active lead of that parent project; M = active Member including leads; I = internal active role including advisors; P = project participant with M; S = live sponsor grant on this exact page and approved revision. `manage` means read, insert, update and trash if T, subject to §4 and the transitions below. No direct client hard delete. `system` means no client write, only a named server transaction. `read` never grants edit. Every policy requires a valid device, invitation and current role except server-only jobs, public intake and initial link redemption. Check both old and new rows, including parent FKs. Hidden or trashed ancestors hide children. Board restores from trash only after revalidating dependencies; immutable journals use reversals, not trash.

### 6.1 People and projects

| Table | Columns beyond common fields | Row policy and constraints |
|---|---|---|
| people T | name:str, status:enum Active/Alumni, kind:enum internal/external, joined:day, erased_at:instant? | B manage; self read; M read internal safe directory; advisors see project display names by projection. Self name edit only. No S directory. |
| identities | person:→people, auth_id:uuid? unique, email:str unique normalised, enabled:flag, invited_at:instant, revoked_at:instant? | B and self read; invited identity transaction only writes. One per person. No browser email lookup. |
| phones T | person:→people unique, phone:str | B manage only. Include subject's number only in verified privacy export. |
| profiles T | person:→people unique, major:str?, grad_year:int?, team:enum?, skills:set, sponsor_consent:flag, consent_at:instant? | B manage academic fields, M read active directory, self edit own major/year/skills and grant or withdraw consent. B may revoke, not grant on behalf. |
| roles | person:→people, role:enum Board/Member/Advisor/Sponsor, office:enum President/VP/Treasurer/Secretary?, start:instant, end:instant? | B manage by grant/end; self read own. Unique live role/person, one live holder per office. No mixed sponsor. Lead comes from projects. |
| invites T | identity:→identities, issuer:→people, page:→pages?, expires:instant, accepted:instant?, revoked:instant?, delivery:enum queued/sent/failed | B read and issue/revoke by transaction; system redeems once for the matching identity. Never store raw magic tokens. |
| devices | person:→people, auth_session:uuid unique, issued:instant, expires:instant, revoked:instant? | System registers once from verified session creation, not refresh. Self/B inspect or revoke; no client extension. Sponsor access also checks grant. |
| preferences | person:→people unique, digest:flag, locale:str, theme:enum light/dark/system | Internal self read/update only; system creates, digest defaults on. |
| activity_days | person:→people, visited:day | System records one internal work view per person/day, B aggregate only, self read. No clickstream. |
| projects T | name:str, slug:str unique, status:enum, lead:→people, description:str, cover:→images?, archived_at:instant? | I read summary; B manage; L edit own content only. Lead must be an active participant. Archive/lead reassignment B only. |
| memberships | project:→projects, person:→people, start:day, end:day? | B/L add/end eligible M on project, I read current roster, B/self history. One live pair; cannot remove current lead. |
| milestones T | project:→projects, title:str, due:day, completed:instant?, position:rank | I read, B/L manage on project. S never queries originals. |
| project_links T | project:→projects, kind:enum GitHub/CAD/OneDrive/Drive/other, title:str, href:url | I read safe project resources, B/L manage; reject credentials and secret URLs. |

### 6.2 Shared work and communications

| Table | Columns beyond common fields | Row policy and constraints |
|---|---|---|
| boards T | kind:enum project/event/club, project:→projects?, event:→events? | Exactly one matching owner or neither for singleton Club. I read project boards, B all. System lifecycle with parent; B/L configure own scope. |
| board_columns T | board:→boards, name:str, position:rank, limit_count:int?, semantic:enum backlog/todo/doing/review/done/other | Same read as board. B/L manage allowed board only. Positive cap; one done. |
| tasks T | board:→boards, lane:→board_columns, position:rank, title:str, body:str, due:day?, priority:enum, blocked:flag, reason:str?, github:url?, creator:→people, completed:instant? | Lane must match board. B manage, I read project cards, P create/edit, L trash. Event assignees use restricted projection and progress transaction only; no direct event table read. |
| assignments T | task:→tasks, person:→people, assigned_by:→people | Same reads as task, own assigned event via projection. B or project P add/remove eligible participants. Unique live pair. Club only B. |
| labels T | board:→boards, name:str | Board readers read, B/L manage scoped labels. Unique folded name per board. |
| task_labels T | task:→tasks, label:→labels | Task readers read; B or P link/unlink same-board labels once. |
| checks T | task:→tasks, body:str, position:rank, checked:flag, checked_by:→people? | Task read/edit scopes; B/L or P manage checklist entries; assigned event helper reads and toggles only given checks via transaction. |
| comments T | task:→tasks, author:→people, body:str | Task readers read. B/L moderate, eligible P create, edit/trash own while eligible. Event helper reads/adds safe comments on given task only. |
| mentions T | comment:→comments, person:→people | System derives unique eligible mentions on save. Inherit comment read, no hidden directory expansion. |
| task_links T | task:→tasks, author:→people, title:str, href:url | Task readers read, B/L manage, P add and change own; event links only if included in reviewed instructions. |
| time_entries T | task:→tasks, person:→people, worked:day, minutes:int | Self log/edit own on eligible tasks, B manage, L read led totals. Positive minutes, maximum 1,440 per person/day. |
| credits | task:→tasks, person:→people, completed:instant, undone:instant? | System snapshots unique assignments on completion, closes on reopen/trash. B/self read. Historical credit independent of current assignment. |
| inbox T | recipient:→people, kind:str, target_type:str, target_id:uuid, event_key:str, read_at:instant? | System creates, recipient reads current authorised items, marks and dismisses own. Unique recipient/event. Format messages at read. |
| outbox | recipient:→people, event_key:str, kind:str, target_type:str, target_id:uuid, due:instant, state:enum queued/sending/sent/failed/suppressed, attempts:int, provider_id:str?, error_code:str? | System only; unique recipient/event/channel encoded in key. B sees failures via sanitised projection. No tokens or rendered bodies. |
| suppressions | identity:→identities unique, reason:enum bounce/complaint, since:instant, cleared:instant? | Verified provider webhook writes; B read and initiate verified recovery only. |

### 6.3 Operations and sponsor isolation

| Table | Columns beyond common fields | Row policy and constraints |
|---|---|---|
| event_templates T | title:str, steps:set, active:flag | B manage ordered nonempty steps. New revision on edit, one active default. |
| events T | title:str, starts:instant, ends:instant, room:str, organiser:→people, audience:str, expected:int, budget:money, status:enum, template:→event_templates, approved_by:→people?, approved_at:instant?, attended:int?, report:url?, sequence:int | B manage. Calendar projection returns title, time, room and cancellation only to advisors for approved/previously approved events and assigned M for their own events. Stable calendar UID from id. |
| companies T | name:str, sector:str?, stage:enum, package:enum?, offer:money?, terms:str?, owner:→people, follow_up:day?, notes:str, import_id:→imports? | B manage only. Offer optional before proposal. Unique normalised name unless Board resolves ambiguity. |
| contacts T | company:→companies, name:str, email:str, identity:→identities? | B manage only. Unique email per company; link invited identity only for sharing. |
| correspondence T | contact:→contacts, direction:enum inbound/outbound, sent:instant, subject:str, summary:str, logged_by:→people | B manage manual entries, not mailbox contents. |
| imports | file_hash:hash unique, actor:→people, valid:int, rejected:int, committed:instant? | B preview/commit via importer, B read. No retained raw CSV. |
| pages T | company:→companies unique, slug:str unique, published_revision:int?, revoked:instant? | B manage; S reads safe rendering only. No sponsor enumeration. |
| page_versions | page:→pages, revision:int, heading:str, logo:→images?, approved_by:→people?, approved_at:instant? | B draft/approve, system freezes approved pair. S read approved current projection only. Unique page/revision. |
| grants | page:→pages, contact:→contacts, granted_by:→people, expires:instant?, revoked:instant? | B issue/revoke. System checks identity and company match for every read; no S listing. |
| page_projects T | revision:→page_versions, project:→projects, display_name:str, done:int, total:int, as_of:instant | B select funded pair and snapshot counts, S approved fields only. Require matching sponsor funding relationship and 0 ≤ done ≤ total. |
| page_entries T | revision:→page_versions, post:→posts, title:str, excerpt:str, position:rank | B select reviewed copy from approved revision; S read safe text only. No internal navigation. |
| page_people T | revision:→page_versions, person:→people, contribution:str | B select, S projection only while profile consent true; never expose ID, contact or roles. |
| images T | purpose:enum project/event/inventory/receipt/journal/page/logo, object_key:str unique, mime:str, bytes:int, width:int, height:int, digest:hash, alt:str, uploader:→people, state:enum pending/ready/rejected, sponsor_consent:flag, public_consent:flag, evidence_ref:str? | System writes verified metadata. B manage; L upload for led covers/logs. Read via authorised parent signer only. No general bucket listing. Receipts B only. |
| image_subjects T | image:→images, person:→people?, evidence_ref:str, sponsor_ok:flag, public_ok:flag, withdrawn:instant? | B records documented permission including nonmembers by opaque reference. Self withdraw own. Missing evidence denies sharing; no S lookup. |
| galleries T | image:→images, event:→events?, post:→posts?, revision:→page_versions?, position:rank | Exactly one parent. B manage, L manage led draft photos. Read through parent and purpose-specific consent gate. No receipts. |

### 6.4 Lab, finance, governance and publishing

| Table | Columns beyond common fields | Row policy and constraints |
|---|---|---|
| items T | name:str, category:str, location:str, photo:→images?, threshold:int, borrowable:flag | B manage; M view safe catalogue and computed availability. Nonnegative threshold. |
| stock_moves | item:→items, delta:int, reason:str, expense:→expenses?, actor:→people, operation:str unique | B read/post via stock transaction, system posts purchase once; no edits. Nonzero signed units. |
| loans | item:→items, borrower:→people, units:int, checked_out:instant, due:instant, returned:instant?, returned_by:→people? | B or borrower read, checkout and return by locked transaction only. Positive units. No rewrite of closed loans. |
| sources T | kind:enum sponsor/AUI/other, company:→companies?, label:str | B manage. Company required only for sponsor, one per sponsor. |
| allocations T | project:→projects, source:→sources, amount:money, starts:day, ends:day | B manage. Nonnegative, no overlapping periods for same pair. Preserve referenced allocations. |
| requests T | requester:→people, item:str, link:url, cost:money, project:→projects, reason:str, state:enum pending/approved/rejected/purchased/cancelled, response:str?, decided_by:→people?, decided_at:instant? | B read/decide via transaction; M create as self, read own, change/withdraw pending only. No source fields. |
| commitments | request:→requests unique, allocation:→allocations, reserved:money, released:instant?, override_reason:str?, approved_by:→people | B only via decision transaction. Release on cancellation/purchase. Match project. |
| expenses | request:→requests?, project:→projects, source:→sources, allocation:→allocations, amount:money, spent:day, receipt:→images, description:str, actor:→people, reverses:→expenses?, override_reason:str?, operation:str unique | B-only immutable posting. One original per request, one opposite reversal per original. Match allocation project/source and period; positive unless reversing. |
| meetings T | title:str, starts:instant, agenda:str, minutes:str, board_only:flag | B manage. Named active attendees read non-private only. Default private. |
| attendees T | meeting:→meetings, person:→people, attendance:enum invited/present/absent/excused | B manage; self read own on readable meeting. Unique pair. |
| decisions T | meeting:→meetings, body:str, action:flag, task:→tasks? unique | B manage and convert once. Attendee read through meeting; suppress task reference when inaccessible. |
| applications T | name:str, email:str, major:str?, grad_year:int?, team:enum, skills:set, notice_at:instant, stage:enum, notes:str, accepted_person:→people?, reviewer:→people? | Public has no table privileges. Verified intake inserts New only. B manage/review. One open application per normalised address. |
| posts T | project:→projects, slug:str unique, author:→people, byline:str, title:str, summary:str, body:str, dated:day, revision:int, state:enum draft/submitted/changes/approved/open/merged/live/failed, approved_hash:hash?, approver:→people?, approved_at:instant? | B manage/approve. L read led, create/edit/trash draft or returned content and submit. No self-setting approval fields. |
| publications | post:→posts, revision:int, digest:hash, branch:str, pr:url?, commit_sha:str?, state:enum queued/open/failed/closed/merged/live, error_code:str?, attempts:int | System writes after approval, B and current L read status. Unique post/revision. |
| audit | actor:→people?, action:str, entity:str, target:uuid, field_names:set, before_safe:json?, after_safe:json?, correlation:uuid | Trigger only append; B read. Record status, position or changed field names, not sensitive values. Null actor for system. |
| privacy_cases | person:→people, kind:enum export/erase, requested:instant, verified:instant?, completed:instant?, exception:str? | Self submit/read safe status; B handle verified cases. System completes. No export blob stored. |
| job_runs | job:str, run_key:str unique, started:instant, finished:instant?, status:enum running/ok/failed, count:int, evidence_ref:str? | Scheduled identity writes bounded results; B read. No credentials or signed URLs. |

**Enforcement contract.** Enable and force RLS on every application table. Revoke broad grants and expose only necessary columns/procedures. Use invoker views for ordinary lists. For event helpers, sponsor pages, attendee decisions, exports and aggregates expose typed projections backed by narrow, non-login, non-BYPASSRLS roles with explicit policies, fixed search paths and caller checks. Deny base-table access wherever fields differ. Derive the actor from verified Auth, never an input ID. Protect mutations with column grants, constrained transactions, matching parent checks and version comparisons. Keep policy membership helpers separate from recursive roster queries. Index foreign keys, live role pairs, ordered lanes, assignments, due dates, open loans, grants, outbox due/state and trash deadlines. Unique live indexes exclude trash. Restore conflicts require resolution, never overwrite.
## 7. Screens and navigation

**ASSUMPTION A7:** On desktop use a left rail and persistent page title. On phones use My tasks, Projects, Inbox and More, with Club visible only to Board. Advisors land on Projects. Sponsors get a separate page shell with sign out only. Global shortcuts are personal surfaces, not a third workspace. Every record has Copy link using an opaque ID and no access token. A forwarded link never grants access. Forms are routes or keyboard-accessible sheets with deep links and a return path.

- **Projects** → directory → overview / board or list / milestones / people / resources / journal / settings.
- **Club** → operations board / events / sponsors / inventory / finance / meetings / recruitment / publications / reports / administration.
- **Personal** → My tasks / Inbox / directory / calendar / my meetings / loans / requests / contributions / settings. Hide unauthorised destinations, including counts.

All lists distinguish loading, no results and failure. Clear filters without losing data. Save errors preserve in-memory drafts while authorised. Access loss clears protected state and shows “Unavailable or no longer shared” without naming the resource. No stale private data on offline screens.

| Route or page | Shows and primary action | Empty state | Error and recovery |
|---|---|---|---|
| `/sign-in`, `/auth/confirm` | Email, request link, confirm on device, sign out | Enter invited email | Expired/used: request fresh link; no address disclosure |
| `/apply` | Public notice, form and challenge; submit | Explain required fields | Inline validation, refresh challenge or retry later |
| `/me/tasks` | Four date groups; filter, open, complete | No open assignments; browse projects | Reconcile stale move and reload affected card |
| `/inbox` | Unread and all; mark, dismiss, open | Caught up | Restore failed read state and retry |
| `/me/settings` | Profile, consent, theme, digest, devices, export/erase | Complete optional fields | Show invalid field or verification status |
| `/members`, `/members/:id` | Safe directory, team and project filters, contribution links where allowed | No matches | Reset filters or return to directory |
| `/projects`, `/projects/new` | Status, lead, cover, progress; search/create | Board creates first project | Slug conflict: edit; failed upload: save without cover |
| `/projects/:id` | Overview, dates and links; open board | No milestones yet | Missing project: back to directory |
| `/projects/:id/milestones`, `/resources` under project | Dated checkpoints, links, ordering, completion | Add first checkpoint or resource | Invalid URL or stale version: correct/reload |
| `/projects/:id/people`, `/settings` under project | Roster, lead, metadata, columns, WIP, archive | Invite via Board if no eligible people | Block lead removal or unsafe column deletion |
| `/boards/:id`, `/boards/:id/list`, `/club` | Project, event or Club cards, filter, move, create, switch layout | Add card or clear filters | Show WIP conflict, revert move; reconnect and refresh |
| `/tasks/:id` | Full card or given event subset; comment, check, time, share | Prompt for assignee and due date | Block unsafe mention or stale update; compare versions |
| `/calendar` | Permitted events by month and agenda, export `.ics` | No visible events this month | Invalid date: reset to today |
| `/club/events`, `/club/events/history` | Upcoming or historical plans; search, create | Start from template | Query failure: retain search and retry |
| `/club/events/:id`, `/club/events/template` | Plan, board, approval, draft email, attendance, photos, report; edit template | No photos/report; default steps | Show room/time errors or copy email draft |
| `/club/sponsors`, `/club/sponsors/import` | Pipeline, follow-ups, CSV mapping and preview | Import companies | Per-row errors; no silent partial import |
| `/club/sponsors/:id` | Terms, contacts, notes, correspondence, funding, next step | Log first email | Duplicate contact: select existing |
| `/club/sponsors/:id/page` | Select, preview, approve, share, revoke | Unpublished preview | Explain missing consent or stale revision |
| `/s/:slug` | One authorised sponsor page, as-of date, photos, excerpts | Approved page with no updates yet | Generic revoked/expired screen, no other links |
| `/me/loans`, `/inventory/:id` | Catalogue, availability, due dates; borrow or return | Nothing borrowed | Last unit taken: refresh quantity |
| `/club/inventory` | Items, thresholds, adjustments, open loans | Add item | Reject negative stock; show open loans |
| `/me/requests`, `/requests/:id` | Own request form, status, decision; submit or withdraw | Request first item | Show amount/link errors or changed decision |
| `/club/finance`, `/club/finance/:id` | Allocations, approval queue, expenses, receipts; approve, buy, reverse | Set funding source and allocation | Block overspend or missing receipt; retry safely |
| `/me/meetings`, `/meetings/:id`, `/club/meetings` | Permitted agendas and decisions; Board records attendance and converts actions | No meetings visible | Lost access clears minutes; existing task opens instead of duplicate |
| `/club/recruitment`, `/club/recruitment/:id` | Stage columns, application, accept/reject | Copy public form URL | Existing identity: review link; retry mail only |
| `/projects/:id/journal`, `/journal/:id` | Draft editor, preview, validation, submit, PR status | Write first log | Highlight invalid content; keep draft private |
| `/club/publications` | Revision diff, image rights, approve, return, retry PR | No pending reviews | Stale hash requires new review |
| `/me/contributions`, `/club/reports` | Period, member counts, sponsor reconciliation; generate PDF | No credited work / no expenses | Show mismatched source or retry generation |
| `/club/admin/people` | Invite, change role, transfer lead, exit, privacy cases | No pending invitations | Block last Board removal; correct bounced address |
| `/club/admin/audit`, `/club/admin/trash` | Filter activity, inspect safe changes, restore | No changes or trash | Parent missing or name taken: resolve before restore |
| `/club/admin/health`, `/club/admin/handover` | Job freshness, quotas, mail failures, restore evidence, guide | Run first drill | Stale checks marked unknown, not healthy |
| Unmatched route / offline / outage | Safe explanation, retry, sign out, home | No cached private shell data | Show support route without exposing details |

## 8. Notifications

**ASSUMPTION A8:** Immediate means enqueue with the transaction and attempt delivery within 60 seconds. Use Resend SMTP for Auth mail and its API for application mail. One opted-in digest per local date at 08:00, due today through the next two days plus overdue. Avoid amounts, contact details, private text and attachments in email. Message examples below use placeholders. Link to the authorised item, never a reusable sign-in link except Auth messages.

| Event | Recipients | Channel | Message |
|---|---|---|---|
| Invitation or sponsor grant | Invited address | Immediate email | “You’re invited to Axis. Confirm access.” |
| Requested login | Eligible address only | Immediate email | “Sign in to Axis. Use this link once.” |
| New assignment | Each newly assigned person | In-app + immediate email | “You have a new task. Open it in Axis.” |
| New @mention | Mentioned authorised person | In-app + immediate email | “You were mentioned in a comment.” |
| Request submitted | Board | In-app | “A purchase needs review.” |
| Approved / rejected | Requester | In-app + immediate email | “Your request was {decision}. View the comment.” |
| Due soon / overdue | Current assignees | In-app + digest | “{n} overdue, {m} due soon.” |
| Company follow-up due or overdue | Board owner, Board queue | In-app + digest | “{n} sponsor follow-ups need attention.” |
| Threshold crossed | Board | In-app | “{item} is low: {available} available.” |
| Loan due / overdue | Borrower; Board for overdue | In-app + digest | “Return {item} by {date}.” |
| New application / build log submitted | Board | In-app | “A submission is ready for review.” |
| PR opened, failed or deployed | Board and current lead | In-app | “Journal update: {status}.” |
| Overspend override or missing lead | Board | In-app | “Review {exception}.” |
| Bounce, quota risk or failed backup | Board / club operations mailbox | In-app when available; independent Actions alert for job failure | “Delivery or scheduled job needs attention.” |

Deduplicate by event, version, recipient and channel. Collapse assignment and mention for the same action into one email with both reasons. Retry only transient failures with backoff and stable provider idempotency key. On uncertain delivery reconcile provider status before replay. In-app delivery does not depend on Resend.

## 9. Edge cases and recovery

**ASSUMPTION A9:** Prefer explicit conflicts over silent overwrites. Record actor, time, object and result in the same transaction as each successful change.

| Case | Behaviour and test oracle |
|---|---|
| Member leaves | Atomically mark Alumni, close memberships and roles, revoke devices, pending links and grants, suppress queued mail, unassign open work, route orphaned tasks and loans to Board. Preserve past credit. Transfer leadership first or assign an active Board caretaker in the same transaction. Verify an old token, open tab and copied URL cannot fetch fresh data. Handle erasure separately (§12). |
| Lead changes | Board selects active replacement. Add membership and transfer rights together. Prior lead keeps ordinary membership unless removed. Refresh open settings, transfer draft custody with original byline, invalidate unsubmitted approvals. Never leave two active leads on one project. |
| No assignee | Allow the card; label Unassigned, expose filter, omit My tasks and personal mail. Flag active unowned work to lead or Board. |
| Archived project | Confirm unresolved loans, requests and tasks. Resolve or move pending approvals first. Freeze engineering changes and reminders; retain readable history, credits, receipts and returns. Board can restore without duplication. Review sponsor snapshots separately. |
| Simultaneous moves | Lock affected lanes in stable order and compare card version. First valid commit wins. Second gets a conflict with current position, not a silent retry. Refresh card and counters, offer deliberate retry. Test different cards competing for one WIP slot. |
| Sponsor revoked | End page grant immediately, revoke associated sessions and pending invites, invalidate page, recheck every private asset fetch. Reauthenticate for remaining grants. No promise to recall screenshots, downloaded bytes or already public Git history. |
| Over budget | Lock allocation, calculate shortfall including concurrent commitments. Default block. Any Board officer may explicitly confirm an override with reason. Audit deficit and notify Board. Reject missing reason; no stock or money changes on failure. |
| GitHub PR fails | Keep approved hash and stage. Before retry search for existing branch, commit and PR. Resume only missing step. Back off for rate limits, stop on permissions, slug conflicts, consent loss or new base incompatibility. Show CI failure separately from deployment failure. Never fall back to main. |
| Email bounces | Verify webhook signature and event uniqueness. Suppress hard bounce/complaint immediately, retry temporary failure only. Board corrects and reverifies address, revokes old links and resends once. Keep task accessible in app. |
| Supabase paused | Show read-unavailable screen, no fake saves. Independent workflow alerts club maintainers. Authorised operator resumes in Supabase, verifies Auth, RLS, Realtime, job watermark and backup, then replays missed jobs once. If not restorable use §12. A scheduled request cannot guarantee availability. |

## 10. Architecture

**ASSUMPTION A10:** Use a dedicated private `auirobotics/axis` repository, Vite, React and TypeScript for one English SPA. No change to the public site's build, DNS apex or hosting. Keep user-facing strings in locale catalogues; UTF-8 content, language metadata and bidirectional text remain independent of interface locale. Add an approved Microsoft identity provider later by linking the verified provider subject to an existing invited identity, never by trusting an email suffix.

```mermaid
flowchart LR
  DNS[Cloudflare DNS] --> Web[Netlify Axis SPA]
  Web --> Client[Phone or desktop]
  Client --> Auth[Supabase Auth]
  Client --> API[Supabase Data API]
  Client <--> Live[Supabase Realtime]
  Client --> Edge[Supabase Edge Functions]
  API --> DB[(Postgres with RLS)]
  Live <--> DB
  Edge --> DB
  Auth --> Mail[Resend SMTP and API]
  Edge --> Mail
  Client -->|Signed staging PUT| Media[(Private R2 images)]
  Edge <--> Media
  Edge -->|Approved PR only| Site[Website GitHub repo]
  Site --> Public[Existing Netlify site]
  Repo[Private Axis repo] --> Web
  Repo --> Jobs[GitHub Actions]
  Jobs -->|Dump and health check| DB
  Jobs -->|Signed scheduled calls| Edge
  Jobs --> Backups[(Private R2 backups)]
  Media -->|Incremental copy via job| Jobs
```

| Boundary | Work and authority |
|---|---|
| Browser | Render accessible views, forms and Markdown, optimistic moves, URL filters, PWA install, calendar files, draft mail, image preview and initial resize. Use public Supabase URL and publishable key with caller JWT. Never trust a browser role, price calculation, MIME type or file path. |
| Supabase Auth and Postgres | Disable public signup and password flows. Board invite service pre-creates identity, sends link via custom SMTP; later request links without account creation. Confirm on intentional user action, exchange single-use token and remove it from URL before loading other resources. Exact redirect allowlist. Reject password-based sessions even if a raw provider endpoint exists. Enforce eligibility and 30-day absolute device cutoff from trusted session creation on every RLS call; refresh cannot reset it. Require short-lived magic tokens (15-minute target). |
| Data API and Realtime | Ordinary reads under RLS. Transactional procedures for role transitions, WIP moves, commitments, stock, decisions, audit and outbox. Subscribe only while a permitted board is visible. Send authenticated, minimal invalidations, not full confidential cards. Refetch via RLS on change, reconnect, foreground and permission changes. No raw delete broadcasts, public channels or sponsor subscriptions. |
| Edge Functions | Privileged invite/redemption operations, verified public applications, R2 signing/validation, consent-protected streaming, CSV preview/commit, mail dispatcher and verified webhooks, PDF generation, controlled privacy export, GitHub App PR creation/status. Authenticate and authorise before side effects. Use caller-scoped queries; isolate exceptional admin calls behind narrow operations, never a general service-key proxy. |
| GitHub Actions | Private repo schedules nightly encrypted backup, daily real health query and digest dispatch. Run UTC schedules bracketing local 08:00 and use local-date gate and unique job key. Include overdue checks, consent/trash cleanup and job freshness. Expose manual rerun. No reliance on exact cron timing. Use a transactional database webhook for immediate email, short interval retry via scheduled database job, not a once-daily immediate queue. |
| GitHub App | Installed on the website repository only, contents and PR write plus required metadata/check reads. Mint short-lived installation credentials. Validate allowlisted paths and target, isolate branch creation and never grant administrative bypass. Require human website review. No public PR workflow receives Axis secrets. |

### Private image flow

1. **ASSUMPTION A11:** Accept JPEG, PNG or WebP up to 5 MiB and 16 megapixels. Reject animation, SVG, malformed files, document uploads and embedded active content. Resize in browser to at most 1,920 px on the long edge; permit up to 2,400 px for legible receipts. Target 1 MiB final maximum. Ask for a clearer image rather than accepting an unreadable receipt.
2. Edge verifies session, role, parent, purpose and quota. Issue one random staging key, signed PUT with exact content type, checksum and bounded length where enforceable, expiring after 60 seconds. Limit CORS to Axis. No bucket credentials, public listing or public write. A signed PUT may be replayed until expiry; it must never overwrite a final object.
3. Edge verifies actual length, signature bytes and decoded dimensions, strips metadata, re-encodes and writes an immutable final object under a different key. Validate memory and CPU on Free before launch. Fail closed if validation cannot complete. Store hash, alt text and separate consent flags. Clean staging and orphans daily. Recheck consent after changes; never reuse a receipt as a gallery image.
4. Sign short private reads for low-risk authorised content only. Stream sponsor media and receipts through an authorising function with `no-store`; do not hand out reusable asset URLs. Limit thumbnails and measure egress. Only the journal workflow copies Board-approved public derivatives to GitHub. The original club artwork is not processed as a user upload.

### Hosting, ownership and secrets

- In Cloudflare add DNS-only CNAME `axis` → the exact assigned Netlify site host. Add custom domain, verify TLS, SPA history fallback, immutable hashed assets and no-cache shell. Preview builds use synthetic fixtures only. Confirm the selected Netlify plan can deploy a private organisation repo; if blocked, Actions builds and publishes the static output to Netlify on approved pushes with a scoped deploy credential. Do not make the repository public.
- Club mailbox owns billing, recovery, domains and organisations. Use named delegated operators with MFA where providers require individual logins, never a shared GitHub password or a graduating student's personal namespace. Maintain two independent club custodians and offline recovery material.
- Edge secret store: restricted R2 staging/media keys, Resend API and webhook secret, GitHub App private key, challenge secret, scheduled-call verifier and privileged Auth credential. Supabase Auth stores SMTP credentials. Actions secrets: TLS database backup credential, backup bucket key, media read key, encryption public key and scheduled caller key. Keep the decryption private key outside CI and R2. Rotate on turnover and incident. Never place secrets in `VITE_*`, Git, artifacts, URL logs or previews.

### Resend and Cloudflare DNS

**ASSUMPTION A12:** Send as `Axis <axis@auirobotics.com>` through a verified domain. These are configuration templates, not live records. Check existing DNS and use exact regional values from Resend. Do not replace the university or club's existing inbound mail routing.

| Host relative to auirobotics.com | Type | Value / check |
|---|---|---|
| `send` | MX | Priority 10, `feedback-smtp.<assigned-region>.amazonses.com.` or exact provider value for the return path. Not the root MX. |
| `send` | TXT | `v=spf1 include:amazonses.com ~all` if supplied for that return path. Merge into any existing SPF at that exact host; never publish two. |
| `resend._domainkey` | TXT | Exact selector and full public `p=…` value supplied by Resend. Never guess or copy a private key. |
| `_dmarc` | TXT | Preserve existing stronger policy. If none, start `v=DMARC1; p=none; rua=mailto:dmarc@auirobotics.com; adkim=r; aspf=r` only after provisioning a monitored mailbox. Review all legitimate senders before quarantine/reject. |

Configure Supabase custom SMTP with Resend's assigned hostname, TLS port, username and SMTP key, disable tracking for authentication links. Check domain verification, actual received headers for aligned SPF/DKIM and DMARC pass, scanner-safe redemption and bounce handling. Do not modify production DNS during specification work.
## 11. Free-tier budget

**Decision: target MAD 0 incremental monthly spend, not a promise.** A busy day can exhaust transactional email even if the monthly average fits. A free project can pause. A paid domain already in use is not a free service. No automatic plan upgrades. Treat verified quotas, existing organisation usage, billing alerts and a restore drill as launch gates.

**ASSUMPTION A13: all vendor limits, upgrade prices and usage below are planning inputs, not verified quotations.** The live pricing retrieval was blocked. Links are review destinations, not evidence of current terms. Recheck the actual club dashboards and regional billing before provisioning. USD figures exclude tax and currency conversion. Expected usage is per month unless marked daily, peak or retained. Existing public site, other org repositories and shared sending traffic consume headroom if billed together.

| Service and plan to check | Planning free allowance | 35 members | 200 members | If the allowance is exceeded |
|---|---|---|---|---|
| [Supabase DB and Auth](https://supabase.com/pricing) | 500 MB database, 50,000 monthly active users, 2 free projects | 45 MB, 45 active accounts, 1 production | 220 MB, 225 active accounts, 1 production | Alert at 70%; inspect indexes and audit growth. Restriction or read-only risk. Pro estimate USD 25/month plus usage. |
| [Supabase traffic and functions](https://supabase.com/pricing) | 5 GB uncached egress, 500,000 Edge invocations | 0.6 GB including dumps, 6,000 calls | 4.2 GB including dumps, 35,000 calls | Reduce images, payloads and repeat reads before Pro. Do not silently skip backups. Check cached/uncached pools separately. |
| [Supabase Realtime](https://supabase.com/docs/guides/realtime/quotas) | 200 peak concurrent connections, 2 million messages | 12 peak, 40,000 messages | 75 peak, 650,000 messages | Multiple tabs can exceed peak. Share one connection per client, close hidden channels, reconnect with jitter and fall back to refresh. Same Pro baseline, not a separate subscription. |
| [Netlify](https://www.netlify.com/pricing/) | 300 monthly credits; model 15 per production deploy, up to 20 per GB and 3 per 10,000 requests | 4 deploys, 1 GB, 20,000 requests | 6 deploys, 4 GB, 100,000 requests | A shared team cap can pause sites. Batch production releases, cache hashed assets, keep room for rollback. Personal estimate USD 9/month if eligible, otherwise Pro about USD 20/month; verify organisation restrictions. |
| [R2 Standard](https://developers.cloudflare.com/r2/pricing/) | 10 GB-month, 1M Class A, 10M Class B; no direct egress fee | 1.5 GB retained including backups, 2k A / 15k B | 8 GB retained including backups, 12k A / 90k B | Metered beyond free: estimate USD 0.015/GB-month, 4.50/M A, 0.36/M B. Alert before 70%; cap uploads before exceeding, protect restore space. |
| [Resend](https://resend.com/pricing) including SMTP | 100 recipients/day, 3,000/month, 1 domain | 20 typical/day, 600/month | 80 typical/day, 2,400/month | At cap mail may be refused. Keep inbox working; never mark deferred emails sent. Pro estimate USD 20/month for 50,000. No bypass by splitting accounts. |
| [GitHub Free organisation](https://docs.github.com/en/billing/concepts/product-billing/github-actions) | Private repos; 2,000 standard Linux minutes/month, 500 MB Actions artifacts | 300 min, under 50 MB | 900 min, under 100 MB | Keep backups out of artifacts. Blocked jobs at zero spend need manual backup. Standard Linux planning rate USD 0.006/min beyond free if billing enabled. Check [runner tariff](https://docs.github.com/en/billing/reference/actions-runner-pricing). |
| [Cloudflare DNS](https://developers.cloudflare.com/dns/reference/limits/) | Plan conservatively for 200 records on a new free zone | Up to 5 additional records | Same | Reuse valid mail records. Creation can fail at cap. Request review before paid zone; Pro estimate USD 25/month monthly billing. Registration/renewal excluded. |
| [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/plans/) | 20 widgets, unlimited challenges | 1 widget, 100 attempts | 1 widget, 1,000 attempts | Keep one widget and enforce server rate limits. Enterprise price by quote; disable intake rather than bypass verification. |
| Google Fonts / PWA / Outlook exports | Self-host font files with licences. Browser-generated files, no new API subscription | Included in SPA traffic | Included in SPA traffic | No per-user app charge assumed. Club supplies existing client and storage accounts; no Outlook API calls. |

**ASSUMPTION A14: load model.** Sized for a working month, not an annual guarantee. The 200-member case includes 25 other active identities. Typical mail day: 40 nonempty digests, 25 immediate alerts and 15 Auth/invite messages. At 35 use 10, 6 and 4 respectively. Keep an operational reserve for login; SMTP and notification API share the sender's allowance. Do not send blank digests. Stagger voluntary onboarding rather than delaying requested login links. If 200 people need a digest on the same day, **the free mail target and full delivery requirement conflict**. Escalate before reaching that point. Do not silently opt anyone out. A mass invite is not a normal day.

At 200, reserve 3 GB for 30 compressed encrypted dumps averaging 100 MB, 2 GB primary images, 2 GB separate media copies and 1 GB staging/history. Count backup downloads against database egress until metering proves otherwise. Capacity is a ceiling, not a retention policy. Measure rolling seven-day peaks, projected month end, cross-service usage and year-two data growth. At 70% warn Board; at 85% freeze optional previews and large uploads, prioritise access and backups, and decide capacity. Budget controls cannot guarantee zero metered R2 charges. Daily keep-alive is a useful health check, not an uptime guarantee or licence to evade provider rules.

## 12. Non-functional requirements and operator guide

**ASSUMPTION A15:** The SLOs and retention windows below are proposed release gates subject to club and university review. None has been measured on a running Axis deployment.

### Security and privacy

- Reject anonymous table access, cross-project writes, forged role claims, expired devices and uninvited sign-ins at the server. Bootstrapping is a single audited, club-custodian operation creating the first invited Board identity. Disable bootstrap afterward. Reject removal of the last active Board officer. Keep role grants in the database, not editable user metadata. Require fresh magic-link confirmation for privilege changes, account/email changes and bulk exports.
- Short session tokens, refresh rotation, TLS, strict content security policy, self-hosted fonts, no inline scripts, no framing, no third-party analytics on private views. Strip tokens from logs and referrers. Render Markdown with raw HTML disabled and link allowlists. Reject insecure URLs, oversized input, CSV formulas, duplicate webhook replays and invalid signatures. Rate-limit by address and temporary pseudonymous source. Never embed private data in Open Graph previews.
- Revoke on logout, role loss or expiry. Clear client query state and service-worker caches across tabs. Cache only public static assets. No offline data, queued mutations or persistent task snapshots. No email body, secret, phone, application text or financial content in audit diffs. Audit creation, edits, moves, trash, restore, role changes, approvals, exports, grant use and relevant failures. Show Board who, when, object and safe change summary.
- Collect only required information. Review Morocco's personal-data obligations, applicable CNDP formalities, cross-border hosting/transfers, AUI policy and retention requirements with the responsible university contact **before live intake**. Do not claim compliance from architecture alone. Consent is purpose-specific, revocable and off by default. A photo with no identifiable people still requires an explicit Board release for sharing. Public journal approval is not sponsor consent or vice versa.
- Self export: reauthenticate, generate UTF-8 JSON and CSV of profile, own data, contributions, authored content and requests, excluding other people's details and protected organisational material. Stream once, no persistent download URL. Provide Board-mediated verified export for former members. Separate private subject-access handling for Board-only fields.
- Departure without erasure keeps name and credit. On verified erasure remove identifiers, phone, email, identity linkage, profile, personal photos and authored personal details; replace remaining attribution with “Former member”. Redact free text and public copies where controlled. Revoke immediately; ordinary recoverable deletions enter restricted 30-day trash. Block restoration of an erasure case. Preserve only mandatory records under documented restricted hold. Explain copies already exported or committed publicly cannot be guaranteed recalled.
- Purge rejected applications after 90 days, accepted duplicates after 30, delivery metadata and activity days after 30, operational audit after 12 months unless retention review requires otherwise. Delete staged objects within 24 hours. Keep an encrypted independent erasure ledger with opaque IDs until all affected backups expire. At restore reapply removals before any user access. All retention choices need sign-off.

### Performance, reliability and accessibility

| Gate | Test |
|---|---|
| Phone performance | On representative mid-range Android and mobile Safari, 4G cold load: p75 LCP ≤2.5 s, INP ≤200 ms, CLS ≤0.1. Initial compressed JS ≤250 KiB. Lazy-load editors and reporting. |
| Interaction | With 200 accounts, 75 concurrent viewers and 500 cards on the busiest board, p95 normal read ≤500 ms, saved move ≤1 s, second-client display ≤2 s under test network. Measure cold Edge calls separately. Paginate history, thumbnail galleries and virtualise long lists without losing keyboard access. |
| Recovery | Recovery point objective 24 h; recovery time objective 4 h after incident declaration if provider access is available. Alert on missing backup by 26 h. No contractual uptime claim. |
| Accessibility | WCAG 2.2 AA. Manual keyboard, NVDA and VoiceOver pass. Use semantic lists, labelled controls, skip link, logical headings, error summary, visible unobscured focus, no focus traps, reduced motion and live move announcements. Move menu chooses column and position, Enter confirms, Escape cancels, return focus to card. No drag-only action. |
| Layout | Test 320, 390, 768 and 1440 CSS px, portrait/landscape, 200% text and 400% zoom. Prefer 44 px touch controls, never below applicable AA minimum. No page-wide horizontal scroll. Board can scroll within its labelled region; equivalent list reflows. Test long French labels, Arabic content, alt text, captions and keyboard-only login. |
| PWA | Manifest, approved icons, HTTPS and standalone launch. Install on Android and add to home screen on iOS. Reload a deep link. Loss of network shows explicit unavailable state; reconnect fetches fresh authorised data before enabling edits. |

### Admin guide: run, back up and recover

1. **Set up.** Record club-owned service IDs, approved region, recovery mailbox and custodians in a restricted register. Verify DNS, Auth redirects, signed sender, GitHub App scope, RLS denial tests, image access and spend alerts in a disposable environment. Seed the first officer and invite the others individually. Never load real applications into previews.
2. **Daily.** Review failed jobs, invite failures, blocked purchases, low stock and unassigned work. The keep-alive executes a useful authenticated read and records freshness. Independent Actions failure mail goes to club operators even if Axis is unavailable. Check last successful run externally, not just the dashboard.
3. **Nightly.** At 02:17 UTC run a version-compatible `pg_dump` over verified TLS using a restricted backup login with complete app read coverage. Include schema, functions, policies and application data; preserve role grants, migration versions and configuration inventory separately. Validate expected tables and counts, compress and encrypt before upload to a separate private R2 backup bucket. Store timestamp, checksum, schema version, media manifest and row counts. Read back and verify integrity. Retain 30 daily recovery points with 30-day expiry; alert on gaps. No plain dump in Actions logs or artifacts.
4. **Images and Auth.** Copy new immutable media to the restricted recovery bucket by hash nightly; retain deleted versions through the restore window. Test manifest completeness. A database dump is not an Auth session, R2 or provider-settings backup. Keep stable person IDs independent of Auth. Restore identities by verified reinvitation and rebinding, not by restoring old sessions, tokens or provider secrets. Keep a separate encrypted recovery inventory outside the primary account.
5. **Restore.** Declare incident, stop writes and outbound jobs, choose a clean point and verify checksum and key access. Create an isolated compatible Supabase project with email, publication and public access disabled. Restore prerequisites, schema, data, grants, policies and indexes in dependency order. Restore and validate media by checksum. Reapply erasures, revoke all sessions, discard stale outbox deliveries and rebind verified officers first. Compare counts, foreign keys, sample receipts, loan availability, balances, consent and negative RLS cases. Record exceptions and elapsed time.
6. **Return to service.** Require two custodians to sign the restore evidence. Update public endpoint configuration and secrets, redeploy, smoke-test on phone and desktop, enable jobs once, then reinvite in controlled cohorts. Keep prior system read-only until reconciliation. Run an isolated drill each quarter and before annual handover. If the same Cloudflare account is lost, two buckets are not independent disaster recovery; maintain an approved encrypted offline copy with the same expiry.

### New Board handover checklist

- [ ] Name incoming officers and two maintainers. Verify the shared club mailbox, aliases, MFA devices and offline recovery keys with both custodians.
- [ ] Transfer registrar access, renewal responsibility, Cloudflare zone, R2 buckets, API tokens, DNS change history and billing alerts. Confirm the public website still resolves.
- [ ] Transfer GitHub organisation ownership, both repositories, GitHub App installation, Actions secrets, approval rules and emergency rollback instructions.
- [ ] Transfer Netlify sites and deploy credentials, Supabase project and region, database access, Auth templates, Resend sender and suppression management. Verify ownership from the incoming accounts, not screenshots.
- [ ] Transfer controlled OneDrive/Drive folders, funding records, pending recruitment, privacy cases, outstanding loans, commitments, project leads and next sponsor follow-ups. Review consent and every external grant.
- [ ] Restore a backup in isolation, reconcile a sponsor report, send a test invite, test revoked access, open a test board and review the last successful scheduled jobs.
- [ ] Assign incoming offices atomically. Revoke outgoing roles, devices, OAuth grants and provider access. Rotate keys and recovery codes, test again and sign a dated handover record with unresolved risks and owners.

## 13. Phased delivery inside version 1

**ASSUMPTION A16:** Two developers familiar with the stack, a Board reviewer available each week, approved account access and prompt product decisions. Estimates are development weeks, not a delivery commitment. Cross-cutting RLS, audit, trash, privacy, phone usability, tests and documentation ship with each slice. Do not trade them for schedule.

| Phase | Scope | Independent release test |
|---|---|---|
| 1 · Weeks 1–4 | **1 Members, 2 Projects, 3 Kanban, 4 My tasks, 5 Notifications.** Week 1: invite, device cutoff, roles, profiles, first backup. Week 2: project roster, milestones, resources, Club/project boards and list. Week 3: card details, WIP, realtime, keyboard controls, My tasks. Week 4: inbox, mail, digest, PWA, audit, export, restore and pilot. | Invited member completes work on a phone; another viewer sees it; nonparticipant cannot edit; advisor cannot mutate; Alumni lose access. Demonstrate verified backup and delivery before rollout. Event board type ready; event creation follows. |
| 2 · Weeks 5–7 | **6 Events, 11 Meetings, 12 Recruitment, 7 Sponsor pipeline.** Reuse assignments and notifications. | Run a template event with a helper, convert a decision, accept an applicant and reconcile the 50-row import. Board can run operations without any external sponsor access. |
| 3 · Weeks 8–10 | **9 Lab inventory, 10 Budget and purchase requests.** Add source allocations, receipts and locked stock movements. | Request through purchase, post stock once, borrow and return it. Prove no double spend or negative availability. Reconcile by project and source. |
| 4 · Weeks 11–13 | **13 Journal publication, 8 Sponsor pages, 14 Contributions and reports.** Finish annual handover drill. | Test a private publication fixture against website validator, demonstrate consent withdrawal and cross-sponsor denial, verify PDF totals and rehearse leadership change. No real public PR without content approval. |

**Release suite for each phase:** Exercise every allowed and denied matrix action against the API, not just the menus. Include role combinations, old JWTs, wrong parent IDs, unknown ID enumeration, Realtime reconnection, exported data, duplicate webhooks, date boundaries, concurrency and failure injection. Run keyboard and screen-reader flows, both themes, throttled mobile, install, restore and quota checks. Maintain a trace from each M-check to a test result and release commit. All unresolved privacy leaks, silent financial mismatches, lost writes and missing backups block release.

## 14. Brand compliance checklist

Use the [official logotype guidelines v1.1](https://auirobotics.com/brand/kit/aui-robotics-club-logotype-guidelines-v1.1.pdf), including the page 08.1 accent amendment, ahead of conflicting effects on the [public website](https://auirobotics.com). Carry across its direct editorial voice, strong headings, restrained labels and project photography, not its photo-backed logo or full-red theme. Review each route and loading, empty, error, focus, hover, modal and disabled states in both themes.

- [ ] Use only fixed full artwork with “Robotics Club”. Never isolate “AUI”, retype, stretch, rotate, recolour, crop or add transparency, gradients, textures, shadows or glows. No busy pattern or photograph behind the lockup.
- [ ] A: [black](https://auirobotics.com/brand/kit/aui-robotics-club-logo-black.png) on White or Light Grey. B: [pure white](https://auirobotics.com/brand/kit/aui-robotics-club-logo-white.png) on Black or Charcoal, never grey artwork. [White on black](https://auirobotics.com/brand/kit/aui-robotics-club-logo-white-on-black.png) is available as fixed artwork. C monochrome grey only for tonal use; D only official small-scale artwork. Do not synthesise missing variants.
- [ ] E1 [white on red](https://auirobotics.com/brand/kit/aui-robotics-club-logo-white-on-red.png) and E2 [red on white](https://auirobotics.com/brand/kit/aui-robotics-club-logo-red.png) only. Never red artwork on a dark background. Default to neutral versions so red stays below the cap.
- [ ] Measure X as the width of the vertical stem of the I. At least 2X clear on all four sides including at mobile widths. Measure the artwork, not merely the padded canvas. Preserve native aspect ratio. Horizontal lockup ≥160 px wide, stacked ≥64 px. Below minimum show the club name in ordinary text, not a recreated logo.
- [ ] Square favicon, app and PWA tiles use the approved stacked white full lockup on Pure Black with 2X padding. Inspect the [existing stacked artwork](https://github.com/auirobotics/aui-robotics-website/tree/59603b7/public/brand). Obtain a suitable master before exporting larger icons; never stack a horizontal PNG by hand. Check OS masking. Do not create a tiny monogram for browser-controlled sizes.
- [ ] Neutral palette only: Pure Black `#000000`, Dark Charcoal `#222222`, Medium Grey `#888888`, Light Grey `#E5E5E5`, Pure White `#FFFFFF`. Aim for the stated 40 · 30 · 15 · 10 · 5 visual balance across the system. Check both light and dark surfaces; do not force unreadable ratios.
- [ ] Fire Engine Red `#CE2029` is the single accent. At most 5% of any screen. Inspect screenshot area, including active navigation, progress, hover, focus, dots, rules, numbers and underlines. No second accent, tint, shade or gradient. No red text on Black or Charcoal.
- [ ] Use neutral icons and words for all statuses and priorities. Only Urgent and overdue get red status emphasis; never colour alone. Red text only on White or Light Grey and only where contrast passes. Use White for normal-size red text; red on Light Grey falls below 4.5:1. Use an additional white focus outline on Charcoal. Medium Grey is not normal body text on White.
- [ ] Use Montserrat 400/500/600 for headings, titles and figures; DM Sans 400/500/600 for body, labels and data. Self-host the Google Fonts files with licences. Check long labels, line wrapping and script fallbacks without altering the lockup.
- [ ] Verify body contrast ≥4.5:1, large type and necessary non-text marks ≥3:1, focus visible without red, meaningful alt text and no motion required. Repeat on sponsor pages, invitation screens, generated reports and print views. Record reviewer, route, viewport, theme, evidence and result.

## 15. Open questions for the Board

**ASSUMPTION A17:** The defaults below stand for planning only. Each decision has a named role responsible for resolving it, not an assertion that the role has already approved it.

| Decision | Recommended default | Owner / deadline |
|---|---|---|
| Is the address available, and which club mailbox controls recovery? | Reserve `axis.auirobotics.com` only after checking existing records and two custodians. | President, before provisioning |
| Does the club's actual plan support private organisation deploys and the forecast at zero spend? | Verify every §11 allowance, Egress, Actions and shared usage. If mail peaks exceed Free, obtain funding or explicitly revise email scope. | Treasurer and maintainer, before pilot |
| Who can approve retention, data region, transfers, contact collection and image release? | University review before real intake. Use separate sponsor and public permissions. | Secretary, before collecting personal data |
| Does the Board want a stricter rule for self-approved spending or overspend? | Preserve equal rights, require documented overrides and notify all officers. | Treasurer, before phase 3 |
| How should club-only expenses be tagged when there is no engineering project? | Board creates an internal operations cost project with no public slug mapping. No unallocated expenses. | Treasurer, before finance import |
| Should a sponsor receive an expense-bearing report outside Axis? | Keep money Board-only, issue the no-money summary externally unless policy explicitly changes. | President, before sponsor release |
| What counts for certificates when several people finish one card? | One credit per final assignee, hours credited individually; review anomalies rather than rank members. | Secretary, before reports |
| Which sender, room-booking recipient and public application notices are approved? | Configure verified club addresses and university-approved copy; no guessed recipients. | Secretary, before phase 2 |
| How should browser-rendered icons below 64 px be treated? | Seek written brand sign-off on browser scaling and obtain the stacked master. Use text in layouts controlled by Axis below minimum. | Design lead, before PWA release |
| What if an approved public post later loses photo permission? | Immediately remove controlled copies, request a site removal PR and explain public Git history limits before consenting. | Board, before publication |