# P2 Project and crew: build sheet

From PLAN.md section 16 (the pilot track's P2, taken from slices 1.5, 1.8a and 2.2's pilot template; the owner's decision of 14 Nov 2026: "the crew added by the admin"). This sheet sets the order, the tests and the acceptance; PLAN.md stays the authority on what each part does, and this sheet names where P2 has to differ from it. Started 19 Nov 2026, after P1's quality gates.

P2 has no job post, application, offer or signing. The client makes the project; WorkFlow Pro's admin marks it for the pilot and records each crew member with the terms the client and that person already agreed off the app; each crew member confirms those terms in the app. Check-ins, the site pin and photos are P3.

## Where P2 differs from the plan's slices, and why

- **Crew invites belong to the project, not a job.** PLAN.md's `invites` table hangs off a job (1.8a). P2 adds `crew_invites` (an ADDITION for the pilot track): the admin's record of one person, by phone, with the agreed terms. When invite-only jobs arrive (1.6, 1.8a), crew join through jobs as the plan says; `crew_invites` stays for the pilot projects recorded this way.
- **A contract can start from a confirmed crew invite.** PLAN.md's `contracts` row has a unique `application_id` and the agreed `offer_id`. P2's contracts have neither: `origin` is `pilot_record`, `application_id` and `offer_id` stay empty (a check ties them to `origin`), and the contract starts `active` when the worker confirms the terms. No template is rendered and nothing is signed; 2.2's signing applies to contracts made through offers. Section 5.4's machine gains this entry path (an ADDITION).
- **A weekly pay basis.** Section 4's pay bases are daily, monthly and fixed. As section 16's pilot track says, P2 records a day rate (`daily`) or a fixed weekly wage (`weekly`), whose day value is the wage divided by that week's scheduled days (used from P4). The client's answer decides per person.
- **The approximate site point comes from the chosen place for now.** PLAN.md offers a map tap, a GhanaPost GPS code or the chosen place. The map needs the Google Maps key, which waits for the app ID (OPEN-10), and the client is abroad, so their phone's location isn't the site. P2 takes the town or area from `places` (its point is the approximate site point) and keeps a GhanaPost GPS code as text. The map tap joins once the key exists. P3's pin confirmation shows the distance from the approximate point, which catches a pin in the wrong town.
- **`places` and `trades` come forward from 1.2**, because the project needs an area and the crew record needs a trade.
- **The admin can end a pilot contract** (an ADDITION from P2's `/review`, the owner's answer of 20 Nov 2026). Section 5.10 refuses account deletion while a contract is live, and P2 has no other way for a pilot contract to end, so the panel's "End this contract" (`end_contract`: the work finished, or it ended early, with a reason) keeps a way out for everyone. The worker is told.
- **Clients read their crew through `project_crew()`** (the same review): names, trades, pay and statuses, never phone numbers or notes, so OPEN-2's hidden numbers stay hidden in the database too. Crew records themselves are the admin's to read.

## Steps, in order

1. **Organisations, places, trades and projects in the database.**
   - `organizations` and `org_members` (section 4.1). P2 makes only individual organisations: `create_project` makes the caller's organisation, with them as `owner`, on their first project. Employer setup and verification are 1.4.
   - `places`, seeded once with Ghana's populated places from GeoNames (CC BY 4.0; the attribution goes on the legal screen), and `trades`, seeded with the building trades the app's trade glyphs draw (section 4.2).
   - `projects` with P2's fields: `name`, `address_text`, `place_id`, `approx_point` (the place's point), `ghanapost_gps` (format-checked text), `working_days`, `working_hours_start` and `_end`, `start_date`, `is_pilot`, `status`. The pin fields arrive with P3.
   - Commands: `create_project` and `update_project` (org owner); `set_project_pilot` (platform admin), which can't change the mark once the project has a crew invite or a contract (as section 10.1 holds it while offers are open).
   - Access: section 8's rows for these tables. Tests: pgTAP for every policy, command and forbidden write.
   - Built (19 Nov 2026), in `supabase/migrations/20261119090000_places_trades.sql`, `20261119090100_places_seed.sql` (15,925 places, written by `scripts/places-from-geonames.mjs`) and `20261119100000_projects.sql`, tested by `supabase/tests/11_projects_test.sql`:
     - `create_project` takes a client-made id, so a retry is a replay and the same id from someone else is refused (`command_id_reused`). A first project asks for the client's name when their profile has none; an individual organisation keeps no name of its own, so deleting the owner's account leaves none behind.
     - `private.my_org_ids()` and `private.my_project_ids()` are the set helpers the list policies use (section 3).
     - The legal screen's terms gain a credit for GeoNames.
2. **The crew, recorded by the admin.**
   - `crew_invites`: `project_id`, `invited_by`, `phone_e164`, `worker_id` (set when the person signs up and is matched), `name_given` (how the admin knows them, shown only to the admin and the client), `trade_id`, the terms (`pay_basis` `daily` or `weekly`, `daily_rate_pesewas` or `weekly_wage_pesewas`, `working_days`, `hours_start`, `hours_end`, `start_date`), `status` (`sent`, `confirmed`, `declined`, `withdrawn`, `expired`), `decline_reason`, `sent_at`, `expires_at` (14 days). One live invite per phone per project. A non-user's phone number is deleted 30 days after the invite ends (Decision 4), by `housekeeping_purge`.
   - `contracts` and `contract_events` (section 4.5), P2's columns: `mode` `pilot`, `origin` `pilot_record`, `crew_invite_id` (unique), the terms snapshot and its typed columns, `status` `active`, `activated_at`.
   - Commands: `invite_crew_member`, `withdraw_crew_invite`, `resend_crew_invite` (platform admin; the project must carry the pilot mark); `my_crew_invites()` (a worker's live invites, matched by verified phone); `confirm_crew_invite`, which creates the contract, and `decline_crew_invite` with a reason (the worker).
   - Notifications through P1's outbox, which addresses people with an account: a push to an invitee who already has one, "joined your project" to the client, and an ops issue for the admin when someone declines. Section 11's catalogue gains these events. The invite text to someone without an account goes by SMS once the sender ID and the install page exist (both wait for the owner); until then the admin copies it from the panel (step 5).
   - Tests: pgTAP for the matching (verified phone only), each status move, the purge rule, and that a worker never reads another person's invite.
   - Built (19 Nov 2026), in `supabase/migrations/20261119110000_crew.sql`, tested by `supabase/tests/12_crew_test.sql`:
     - The admin's panel makes each invite's id, so a retried invite is a replay. Confirming twice returns the same contract. Commands lock the project before the invite (section 3's order).
     - An invite whose 14 days have run out counts as expired at once; the daily `housekeeping_purge` marks it, and 30 days after an invite ends clears the name and number of someone who never joined. Account deletion clears the person's name and number from crew records (`anonymise_profile`, built on the notifications migration's version).
     - Crew records and contracts are read by the organisation's owner, admin and hiring manager (`private.my_hiring_project_ids()`), the worker once they have answered, and the admin; a worker with an active contract becomes a party to the project.
     - A static check (`scripts/supabase-files.test.mjs`) now pairs every notice type a migration queues with its lines in `_shared/messages.ts`.
     - P1's notification tests now own the admins and notices they count, so the local admin `npm run admin:local` makes no longer breaks them.
3. **The app: the client's project.**
   - Create and edit: name, area (search over `places`), GhanaPost GPS code (optional), working days, working hours, start date.
   - The project screen's setup state: the crew with each person's status (invited, joined, said something's wrong), and facts while the client waits on WorkFlow Pro ("WorkFlow Pro is setting up your project for the pilot", then "WorkFlow Pro is adding your crew").
   - Every state on the state pages, RNTL tests.
   - Built (19 Nov 2026), in `apps/mobile/src/features/projects/` (`ProjectFormScreen`, `ProjectSetupScreen`, `ProjectsScreen`, their view models and `queries.ts`), the routes under `apps/mobile/src/app/(app)/projects/`, and the shared rules in `packages/shared/src/project.ts`:
     - The form's rules are the database's (name, directions, GhanaPost GPS format, at least one day, hours in order), with every field's problem shown at once. A create sends an id the form made once, so a retry after no signal makes no second project.
     - The project's start date is left out of the form: nothing in P2 reads it, and each crew record carries its own start date.
     - Working hours change in half-hour steps and days by chip, with no native picker (D-NATIVE names none).
     - An employer now lands on Projects, with Projects and Account tabs; the Account screen shows the same tabs.
     - New components: `Chip` and `TimeStepper`, on the components state page.
4. **The app: the crew's way in.**
   - After a worker signs in, a matched invite opens "Confirm your work": the client's name, the project and area, the trade, the pay ("GHS 70 a day" or "GHS 450 a week"), days, hours and start date, and "Your client pays you directly, outside the app." Then "Confirm" or "Something's not right" with a reason.
   - After confirming: the worker's contract screen in its before-the-first-check-in state.
   - Every state on the state pages, RNTL tests.
   - Built (19 Nov 2026), in `apps/mobile/src/features/work/` (`ConfirmWorkScreen`, `MyWorkScreen`, the contract screen's state before its first check-in, `my-work.ts` and `queries.ts`), the routes under `apps/mobile/src/app/(app)/work/`, and `public.my_work()` in `supabase/migrations/20261119120000_my_work.sql`, tested by `supabase/tests/13_my_work_test.sql`:
     - A worker now lands on My work, with My work and Account tabs; the Profile tab comes with the worker's profile. Terms waiting to be confirmed come first, one invite at a time; then one engagement opens on its contract, and several on the list (PLAN.md section 14's landing).
     - `my_work()` returns the worker's active contracts with the client's name read live, as `my_crew_invites()` does, so deleting the client's account leaves no name behind.
     - Before check-ins exist (P3), the contract screen shows the pilot notice and the terms, and its slab gives a fact with no action: "Your work starts Mon 23 Nov", "Working today, 07:00 to 16:00", or the next working day.
     - Confirming reloads My work before the invites, so the screen goes from the terms straight to the contract. A note about terms that aren't right is checked as the database checks it (something to say, at most 500 characters), and My work then says "Sent. WorkFlow Pro has your note."
     - The note goes to WorkFlow Pro, and the note screen says so: since the review's narrow reads (step 6), the client reads its crew through `project_crew()`, which leaves notes and numbers out.
     - The empty list offers "Check again", because nothing refreshes My work while it's open.
     - The Detail row (label above value) moved to `components/Detail.tsx`, shared by the client's details and the worker's terms.
5. **The admin panel's pilot page.**
   - Projects (with the client's name), and each project's page: the pilot mark, and the crew: add a person with the terms, each one's status, resend, withdraw.
   - Until the SMS sender ID exists, the invite text and its link show there to copy into WhatsApp.
   - Built (19 Nov 2026), in `apps/admin/app/projects/` (the list, each project's page, its server actions, and the add-a-crew-member form) and `apps/admin/lib/crew.ts`, tested by `apps/admin/lib/crew.test.ts`:
     - The panel reads with the admin's own session and changes things only through the database's commands (`set_project_pilot`, `invite_crew_member`, `resend_crew_invite`, `withdraw_crew_invite`). Each server action checks the admin's access first, and the database checks again.
     - The form reads every field with the database's rules, so the admin sees each problem at once in words: a Ghana mobile number, an amount in cedis with at most two decimals, at least one working day, a day that ends after it starts, a real first day. A refused form keeps what was typed. Each form carries an id made with the page, so a resubmit after a lost answer is a replay.
     - Resend waits an hour after the last send, as the command does, and says until when. Withdrawing asks first. The pilot mark comes off only before the first crew record.
     - Each waiting invite has its text to copy into WhatsApp. It ends with the install page's address once `WFP_INSTALL_URL` holds one; until then the panel says the link is still to come.
     - On a detail page the slab becomes a sticky bar (DESIGN.md), with the project's fact and, before the mark, "Mark for the pilot".
     - A crew record's status and the run of working days moved to `@workflow-pro/shared`, so the app and the panel read them the same way. The crew list keeps the order people were recorded in (`created_at`), since a resend moves `sent_at`.
     - Checked live on the local stack (19 Nov 2026): the list, marking a project, adding two people, the problems of an empty form, a refused duplicate number, and withdrawing.
6. **Checks:** `/review`, `/qa` and `/design-review` on the app and the panel, and `/cso`, because P2 adds data access (RLS) for organisations, projects, invites and contracts.
   - `/review` (19 and 20 Nov 2026): the core pass, four focused readers and the adversarial reader (the owner's answer D1). The owner's answers D2 to D9 are in `docs/DECISIONS.md`. Fixed in `supabase/migrations/20261120090000_review_fixes.sql`: account deletion refused while a contract is live, and `end_contract` as the way to end one; deleting an account clears only the records the person answered or that still wait on their number, and their notes; one active contract per person on a project; at most 20 new projects a day per person; `project_crew()` for the client, and crew records for the admin only; `search_places()`. Then `20261120090100_places_districts.sql` (each place's district, written by `scripts/places-districts-from-geonames.mjs`, and the bigger towns' sizes) and `20261120090200_places_ranking.sql` (exact names first, then names that start with the text, then the bigger towns), tested by `supabase/tests/14_review_fixes_test.sql`. The app and the panel fixes came with their tests.
   - Left open by the owner's choice: section 8's team reads by role wait for the site supervisor (`TODOS.md`, 1.4), and a retry with changed details still returns the first record (section 3's rule).
   - Its functional checks passed on the final code (20 Nov 2026): P2's commands as the app and the panel call them, pgTAP, the admin and scripts tests, the shared rules and RNTL. Checked live in the panel: ending a contract, and adding a person again after their contract ended.
   - `/qa` (20 Nov 2026): the app's web build at 390×844 on the local stack, signed in as the client and as a worker. Five contracts pass: the client's projects with their districts, Change details with the area search, a worker's note when the terms aren't right (refused empty, sent trimmed), what the client sees after it (the status, not the note), and the worker's contract. It found two low copy issues; `/design-review` fixed one, and the other is in `TODOS.md`.
   - `/design-review` (20 Nov 2026): six findings, four fixed and verified. A town named like its district is said once ("Wa, Upper West"), with a regression test. The panel's row buttons keep their labels on one line. The panel header's targets are 48 high. The app's screens stand on the page colour instead of React Navigation's grey. Two are deferred to `TODOS.md`: the client's fact after a worker's note (it needs the owner's wording), and the district in the worker's terms and the panel. Design score A- to A.
   - `/cso` (20 Nov 2026, daily mode over P2's changes since 4591d7c): no supported findings in the assessed scope. Checked: RLS on every new table, with no grants to anon and no table writes outside the commands; every admin command checks the admin first; a worker is matched on their verified phone, which users can't edit; `project_crew()` keeps to the caller's projects and returns no phone numbers or notes; a reused client-made id never returns another organisation's row; `delete_account` runs only as the service role; the panel's actions act only for an admin on a two-factor session. Partial: no scanners ran in the 600-second budget, and dependencies, CI and infrastructure weren't assessed.

## What only the owner can do

- **The SMS sender ID (from P1).** Invite texts go out once Arkesel's sender ID and key are in place; until then the admin copies the invite text from the panel.
- **The install page and its link.** The invite links to an install page on the owner's domain serving the pilot build (section 10.2). Both wait for the app ID (OPEN-10), the EAS build and the domain; P2 builds the record, the matching and the confirmation, and the page comes with the first installable build.
- **The client's answers, entered as data:** each person's pay form (day rate or weekly wage) and amount, the working days and hours, and the start date (`docs/pilot/client-follow-up.md`). The site lead is P3.
- **The wording of "Confirm your work".** It records terms the parties already agreed and says WorkFlow Pro holds no money; it is not a signed contract. The owner approves it, with the legal drafts, before P5.

## Acceptance

- **The client:** makes a project with an area and working hours, and sees the crew's statuses as they change.
- **The admin:** marks the project for the pilot, records four crew members with their terms, and can resend or withdraw an invite.
- **The crew:** each person signs up with the invited number, sees their terms, and confirms them; a contract exists for each, in pilot mode. Someone who says something's wrong reaches the admin.
- **Privacy:** a worker sees only their own invites; the client sees their project's crew; an uninvited worker sees nothing; a non-user's number goes 30 days after the invite ends.
- **Checks:** pgTAP, RNTL and admin tests pass in CI, and `/review`, `/qa`, `/design-review` and `/cso` are done.
