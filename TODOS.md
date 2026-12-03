# TODOS

Deferred work collected on 29 Oct 2026 by the eng phase of `/autoplan`, from the CEO, design, DX and eng reviews of `docs/PLAN.md`. The plan's section 19 stays the authority on what's in scope; this file is the backlog to pick from once the pilot gives data. Nothing here is in Phases 0 to 3 unless the owner moves it in.

## Product

### E1: direct offers to known workers
**What:** Approach C: the client sends an offer straight to a worker's phone, with no job post.
**Why:** Invite-only jobs may feel heavy for a crew the client already knows.
**Context:** Deferred under HOLD SCOPE (plan section 19, design doc Approach C). It skips the apply and offer record the rest of the product relies on, so it needs its own audit trail. Start from slice 1.8a's invite path.
**Effort:** M
**Priority:** P3
**Depends on:** pilot feedback on invite-only jobs

### E2: an independent check
**What:** The client invites a paid inspector or a trusted person who confirms milestones.
**Why:** Some clients abroad may still want someone independent of the crew.
**Context:** Diaspora build services offer this; Open Question 1's site supervisor covers a relative on site for now. The pilot's closing conversation asks whether the crew's own evidence was enough.
**Effort:** M
**Priority:** P3
**Depends on:** the pilot's closing conversation

### E3: weekly evidence digest for the client
**What:** A weekly email summarising check-ins, photos and approvals for the client abroad.
**Why:** A client who doesn't open the app weekly still sees progress.
**Context:** Part of TD-1's pilot-first option at the final gate; if TD-1 picks B, it moves into the pilot path instead.
**Effort:** S
**Priority:** P3
**Depends on:** TD-1

### E4: short video clips as evidence
**What:** Short clips beside spot photos.
**Why:** Some work shows better in motion.
**Context:** Waits until data cost on budget phones is understood from the pilot's top-ups (Decision 7).
**Effort:** L
**Priority:** P4
**Depends on:** pilot data on data cost

### E5: materials deliveries and receipts
**What:** Record deliveries and receipts on the site record.
**Why:** Several competitors verify materials as well as labour.
**Context:** Not part of the labour-evidence pilot.
**Effort:** L
**Priority:** P3
**Depends on:** None

### E6: amounts in the client's home currency
**What:** Show GHS amounts with an approximate home-currency figure beside them.
**Why:** Clients abroad think in their own currency.
**Context:** Needs an exchange-rate source, its date on screen, and wording rules that never promise a rate.
**Effort:** M
**Priority:** P3
**Depends on:** an exchange-rate source

### E7: WhatsApp as a notification channel
**What:** Send notifications through WhatsApp.
**Why:** Many users in Ghana live in WhatsApp.
**Context:** Needs Meta business verification and approved templates; SMS covers critical events now.
**Effort:** M
**Priority:** P3
**Depends on:** business registration

### E8: public share links
**What:** Public links for jobs and profiles (OPEN-13).
**Why:** Sharing a job outside the app brings workers in.
**Context:** Needs a small website and care about what a profile shows publicly.
**Effort:** M
**Priority:** P3
**Depends on:** OPEN-13

### E9: Twi translation
**What:** Translate the app's strings into Twi.
**Why:** Many workers read Twi more easily than English.
**Context:** Strings already go through i18n, Onest sets the Twi letters, and plural rules are ready; the translation itself isn't scoped.
**Effort:** M
**Priority:** P2
**Depends on:** a translator

### E10: site-record signals on worker cards
**What:** With the worker's consent, a checked line such as "checked in on 46 of 48 scheduled days" on their card and in the track-record score.
**Why:** The next client hires on the record.
**Context:** Added by the CEO review; needs consent wording and a rule for what counts.
**Effort:** M
**Priority:** P3
**Depends on:** pilot data

### Product analytics
**What:** An analytics tool beyond the server's own records.
**Why:** Funnels and retention once there are real users.
**Context:** None now: no product-analytics SDK (plan section 13); pilot measures come from the server.
**Effort:** M
**Priority:** P4
**Depends on:** a privacy review under Decision 4

### KoboToolbox trial
**What:** Try KoboToolbox for field data (Open Question 5).
**Why:** A comparison point for structured site records.
**Context:** Not before the personal-data essentials exist.
**Effort:** S
**Priority:** P4
**Depends on:** Decision 4

## Design

### Keyboard shortcuts in the verification queue
**What:** Move between documents and decide from the keyboard, as the review queue does (DS-20).
**Why:** The admin works through the queue at a desk, and a queue that grows with sign-ups is faster from the keyboard.
**Context:** Slice 1.3 built the queue as one block and form per document (`apps/admin/app/verification/`). The review queue's table (`apps/admin/app/review/queue-table.tsx`) has the shortcuts, so sharing that table is the likely way.
**Effort:** S
**Priority:** P3
**Depends on:** slice 1.3

### Dark mode
**What:** A dark theme from DESIGN.md's provisional dark values.
**Why:** Night use and battery on OLED phones.
**Context:** Tokens are named by role, so the switch is mostly values and a contrast pass.
**Effort:** M
**Priority:** P4
**Depends on:** D-DESIGNMD

### Tablet layouts
**What:** Layouts for tablets.
**Why:** Some clients may use a tablet.
**Context:** Phone-first by design; the web QA build runs at 390x844.
**Effort:** M
**Priority:** P4
**Depends on:** None

### Timesheet screen design review
**What:** Run `/design-review` on the timesheet screens at the start of slice 2.5.
**Why:** The design review didn't build a Phase 0 hero for timesheets (F25).
**Context:** Scheduled in the plan rather than built in Phase 0.
**Effort:** S
**Priority:** P2
**Depends on:** slice 2.5

### The district in the worker's terms and the panel
**What:** Return each place's district from `my_work()` and `my_crew_invites()` and show it in the worker's terms, and show it in the panel's project list and page, as the client's screens do (through the same rule that drops a district named like its town).
**Why:** The worker and the admin read "Kasoa, Central" where the client reads "Kasoa, Awutu Senya East Municipal, Central"; the district tells same-named towns in one region apart.
**Context:** Found by P2's `/qa` (ISSUE-002, low, content) and `/design-review` (FINDING-006, polish), 20 Nov 2026. TermsBlock uses the line without a district because the two read functions carry the place and region only; the panel embeds `places(name, region)`. Changing the functions' returned columns is free until the first release (PLAN.md section 15, rule 7).
**Effort:** S
**Priority:** P2
**Depends on:** None

### The client's fact after a worker's note
**What:** When someone in the crew has said their terms aren't right, give the client's project fact (and the panel's) its own line instead of "Crew invited · waiting for them to join", in wording the owner approves.
**Why:** The crew line shows a red "Something's not right" while the fact below it says the client is only waiting; the one sentence the slab holds should own the problem the screen shows.
**Context:** Found by P2's `/design-review` (FINDING-005, medium, content, 20 Nov 2026). Both apps count a note as still in play (`setupFact` in apps/mobile/src/features/projects/project-setup.ts, `projectFact` in apps/admin/lib/crew.ts), so the change is a new fact kind with its strings and tests. The note itself stays the admin's (review D5).
**Effort:** S
**Priority:** P2
**Depends on:** the owner's wording

### Ghana's moving public holidays for the pilot
**What:** Add each public holiday the seed leaves out once the Ministry of the Interior announces it, by migration until slice 2.5's holidays page: Farmers' Day 2026 (sources disagree between Saturday 5 December and Friday 4 December, the first Friday), Constitution Day 2027 (Thursday 7 January, which may move to Friday 8 January), Eid-ul-Fitr and Shaqq Day 2027 (set by the moon), and any declared substitute day, such as a Monday after Independence Day (Saturday 6 March 2027).
**Why:** P3 counts gaps on scheduled days, and a public holiday isn't one. A holiday missing from `public_holidays` shows the crew's day off as "No check-in received".
**Context:** Since the Public Holidays and Commemorative Days (Amendment) Act, 2025 (Act 1142), the President may move a Tuesday-to-Thursday holiday to the Monday or Friday and give the Monday after a weekend one, announced days ahead; Eid-ul-Fitr, Shaqq Day, Eid-ul-Adha, Christmas Day and Boxing Day don't move. The seed (`supabase/migrations/20261121090000_settings_audit_holidays.sql`) holds only the pilot's dates that can't move.
**Effort:** S each time
**Priority:** P2, before the pilot week each falls in
**Depends on:** the Ministry's announcement

### A site lead with no name on the setup screen
**What:** Key the setup screen's Site lead section on there being a lead, not on the lead's name, with a line for a lead whose name isn't known, in wording the owner approves.
**Why:** For a crew member with no name on their account, the section reads "No site lead yet" while the slab says "The site lead proposed the site pin".
**Context:** Seen during P3's `/design-review` fix pass (FINDING-008, 28 Nov 2026). The project route passes only the lead's name (`lead` in `apps/mobile/src/app/(app)/projects/[id]/index.tsx`), so `null` stands for both "no lead" and "a lead with no name"; the slab's facts already have their unnamed forms ("The site lead proposed…").
**Effort:** S
**Priority:** P3
**Depends on:** the owner's wording

### /cso's scanners on a Linux Docker host
**What:** Run `/cso` where gstack can reach a Linux Docker transport (WSL with Docker, or a Linux machine), so gitleaks (secrets and their history), osv (dependencies), semgrep, zizmor (CI) and trivy run; and decide whether to pin the workflows' actions by commit rather than by major tag.
**Why:** P3's `/cso` (29 Nov 2026) was static only, because gstack doesn't support native Windows Docker; its three runs found nothing in the storage rules, the commands' authorization, the Edge Functions or CI, but left secrets history, dependencies and the scanners' own checks unassessed.
**Context:** The runs' reports are in gstack's state folder (`security/cso/`). The workflows use `actions/checkout@v7`, `actions/setup-node@v7` and `denoland/setup-deno@v2` with `contents: read` and no secrets, so a replaced tag's reach is limited; commit pins cost a little upkeep. CLAUDE.md runs the specialist reviews once before the first real user.
**Effort:** M
**Priority:** P1, before the first real user
**Depends on:** WSL or a Linux machine with Docker

### The check-in drawing and keyboard shortcuts on the admin's review queue
**What:** Show each held check-in's setting-out drawing (where it was against the pin and its ring) inline in the review queue's open row, as P3's build sheet sets for step 8, and add the keyboard shortcuts PLAN.md section 14 asks for: move between rows and decide.
**Why:** The admin decides a held check-in from words and figures alone ("398 m from the site pin · accurate to 8 m"); the drawing shows at a glance whether it sat just outside the ring or nowhere near the site. With many held items, the keyboard is the fast path.
**Context:** Found by P3's `/design-review` second pass (29 Nov 2026), which made the queue a table whose rows open their decision (FINDING-012). The app's `SettingOut` component draws the same picture; the panel would need its own SVG, as it draws its status icons. `review_queue()` already gives the distance; a bearing would need adding.
**Effort:** M
**Priority:** P2
**Depends on:** None

### Context lines on Sending and Location and photos
**What:** Give the Sending screen and the Location and photos settings the context line above their titles that the other pushed screens have.
**Why:** P3's `/design-review` trunk test (28 Nov 2026) left them PARTIAL: after FINDING-004 they carry the slab, but nothing above the title says where they sit, and their back link reads only "Back".
**Context:** Both are reached from the Account screen (`SendingScreen.tsx`, `ConsentsScreen.tsx`); `ScreenTitle` takes a `context`.
**Effort:** XS
**Priority:** P3
**Depends on:** None

### The Profile tab lists the trade details twice
**What:** "How employers see you" (the card preview) and "Your trade and skills" both list the main trade, other trades, skills, experience and languages, so the tab runs to about 2,800 px. One option: keep the card preview, and make each edit section a compact summary with its Edit button.
**Why:** Slice 1.2's `/design-review` (1 Dec 2026, FINDING-015, polish). The owner chose to leave the tab's structure until real workers have used it.
**Context:** `apps/mobile/src/features/profile/ProfileScreen.tsx` (`ReadyProfile`).
**Effort:** S
**Priority:** P3
**Depends on:** Feedback from real workers

### One offline pattern for the slab's button
**What:** Offline, the app treats the slab's action three ways: sign-in screens relabel the switched-off button "Needs signal…" with no banner; approvals and the worker's contract show the banner and relabel the button; P2's project form and slice 1.2 show the banner and keep the button's own words. Pick one and use it everywhere. The last is the clearest, because the screen says why once and the button still names its action.
**Why:** Found by slice 1.2's `/design-review` (1 Dec 2026, FINDING-007): the same state reads three ways.
**Context:** `grep -rn "label: t('state.needsSignal')" apps/mobile/src` lists the relabelling screens.
**Effort:** S
**Priority:** P3
**Depends on:** None

### A keyboard focus ring on plain list rows
**What:** Give the rows built from a plain `Pressable` (the town search results in `AreaField.tsx` and the "Before you publish" rows in `ReviewStepScreen.tsx`) the keyboard-only focus ring that `Sink` gives buttons and blocks, through one small shared row component.
**Why:** DESIGN.md asks for focus-visible rings on the web QA build; a keyboard tester there can't see which row is selected. Phones are unaffected.
**Context:** Found by slice 1.2's `/ship` pre-landing review (1 Dec 2026); the owner chose to log it rather than change a shared component at ship time. `Sink.tsx`'s `cameFromKeyboard` shows how to tell keyboard focus from a tap.
**Effort:** S
**Priority:** P3
**Depends on:** None

### Curly quotes and apostrophes in the app's strings
**What:** Set the app's strings in typographic quotes: the three "ID verified" phrases in `en-GB.json` use straight double quotes, and its 206 lines with an apostrophe ("isn't", "Kraphtsmen's") use the straight one. Pick the en-GB style (‘single’ quotes and ’ apostrophes), change every string in one pass, and add a check to the tokens or i18n test so new strings follow it.
**Why:** Slice 1.3's `/design-review` (2 Dec 2026, FINDING-006, polish). The owner chose "Banner now, quotes later": the change reaches every screen, so it's one sweep, not part of a slice.
**Context:** `apps/mobile/src/i18n/en-GB.json`, and the admin panel's strings. Tests that read a string by its exact text change with it.
**Effort:** S
**Priority:** P3
**Depends on:** None

### Single-choice chips read as checkboxes
**What:** Give Chip a radio role (and its group a radiogroup) where only one can be picked: a company's size, an invite's role, phone or email on the invite form, and any other single-choice chip row.
**Why:** A screen reader announces those chips as checkboxes, so a blind user can't tell only one can be chosen (/qa of PR #13, 3 Dec 2026).
**Context:** Chip is shared across the app, so the owner chose one careful sweep over a change at merge time. Multi-select chips (kinds of work, trades) keep the checkbox role.
**Effort:** S
**Priority:** P2
**Depends on:** None

### A team member's notice settings by their team role
**What:** Show each team member the notices their team role receives: a site supervisor and a hiring manager don't get the site pin, photo spot or crew notices, which go to a company's owner and admins.
**Why:** A site supervisor's notice settings list hiring notices they never receive, so those switches change nothing (/qa of PR #13, 3 Dec 2026).
**Context:** The owner chose to leave it for combined slice 3, which builds the notices inbox and quiet hours. `rowsFor` in apps/mobile/src/features/account/notice-settings.ts picks rows by the person's worker and employer flags, not their team role.
**Effort:** S
**Priority:** P3
**Depends on:** combined slice 3 (1.10)

## Developer experience

### On-device diagnostics screen
**What:** A screen showing app version, outbox state and the last sync (X8).
**Why:** Faster support when a crew member's phone misbehaves.
**Context:** A new screen, so out of the DX review's POLISH scope.
**Effort:** S
**Priority:** P3
**Depends on:** None

### Split PLAN.md
**What:** Split `docs/PLAN.md` into `docs/plan/` files (D2).
**Why:** The plan is large; slice build sheets answer most of the need.
**Context:** CLAUDE.md names `docs/PLAN.md` as the source of truth, so a split needs CLAUDE.md's update and the owner's yes.
**Effort:** S
**Priority:** P4
**Depends on:** the owner

### Hosted per-PR web preview
**What:** A hosted web build for each pull request.
**Why:** Share a screen without running anything locally.
**Context:** New infrastructure; Tier 0's fixtures build covers local review.
**Effort:** M
**Priority:** P4
**Depends on:** OPEN-12 hosting

## Engineering

### Unused document uploads and the 20-file limit
**What:** Clean up photos that never reached a document within the hour, rather than at the nightly run.
**Why:** A photo from a failed send counts toward the worker's 20-file limit until `documents_unused_cleanup` marks it (a day after upload, at 02:55). Many failed sends in one day could block uploads until the next day.
**Context:** Found by slice 1.3's /review (2 Dec 2026) and logged, not fixed, on the owner's answer: it needs repeated failures after the upload and before the row is saved. The fix is an hourly schedule and a one-hour age in the job, with its pgTAP case.
**Effort:** S
**Priority:** P3
**Depends on:** slice 1.3

### Re-encode document photos on the server
**What:** Re-encode every uploaded document photo in an Edge Function, so none keeps its metadata.
**Why:** The app re-encodes each photo before upload, which drops its location tag. A photo sent straight to the storage service, bypassing the app, keeps its metadata.
**Context:** Found by slice 1.3's /review (2 Dec 2026) and logged on the owner's answer. Only the admin ever sees these photos, and the metadata is the sender's own.
**Effort:** M
**Priority:** P3
**Depends on:** slice 1.3

### Error reporting for the pilot: Expo Observe or Sentry
**What:** Decide whether Expo Observe keeps the app's error reports or Sentry takes them as PLAN.md planned. Then settle consent, Play's data safety answers and source maps for over-the-air updates.
**Why:** Observe has no filter like the plan's Sentry `beforeSend` allowlist, so error messages stay free of personal data by convention alone. `expo-observe` 58.1 can wait for the user's consent (the config plugin's `consent: 'not-granted'` and `Observe.setConsent()`). Expo stores the IP address of every report, and the country it gives, for 90 days in the US, so Play's data safety form declares approximate location, device or other IDs (the install code), and crash logs and diagnostics (Expo's "App store privacy declarations" page). Updates published by the preview workflow carry no source maps, so their JavaScript stack traces stay minified: `eas update --upload-source-maps` (eas-cli 24.9) uploads them, but the workflow's pre-packaged update job has no such parameter, so it needs a custom step. Once the privacy notice is approved, a change to it bumps `documentVersions.privacy` (`apps/mobile/src/features/account/account.ts`), so everyone agrees to the new text; until then it stays a draft at version 1.
**Context:** The owner chose Observe for timings and error reports on 2 Dec 2026, for now (`apps/mobile/src/lib/observe.ts`).
**Effort:** S
**Priority:** P2
**Depends on:** the privacy notice and consent work before the pilot (P5)

### An api schema of views
**What:** Expose only an `api` schema of views (with `security_invoker` on) and functions to the app, instead of base tables.
**Why:** Base-table renames would never reach app versions in the field.
**Context:** From the eng review (M15). The expand-and-contract column rule in section 2 covers compatibility for now with less machinery.
**Effort:** L
**Priority:** P3
**Depends on:** None

### Add the new trade groups
**What:** Add the trades the owner chose on 3 Dec 2026 to `public.trades` (slug, `trade.<glyph>` name key, glyph key, aliases, sort), with each trade's skills and their en-GB names: plasterers, roofers, POP ceiling fixers, glaziers, aluminium fabricators, scaffolders; AC and fridge technicians, solar installers, CCTV and satellite installers, cleaners; mechanics, auto electricians, sprayers, vulcanisers, metal fabricators, furniture makers.
**Why:** The app serves building and home trades and the metal, wood and vehicle work around them (SUPER_PROMPT section 2, widened 3 Dec 2026); a mechanic or a glazier can't pick their trade today.
**Context:** Each trade has a unique `glyph_key`; no component draws trade glyphs yet, so the glyphs come with that component. The migration goes to dev before its merge, like any slice's.
**Effort:** S
**Priority:** P1
**Depends on:** None; before combined slice 2's job posts

### Alert when sign-in codes fail after Auth's answer
**What:** Tell the admin when `send-sms` logs `send_sms.failed` for texts it finished after answering Auth, as PLAN.md section 7 plans (a Sentry alert when sign-in codes keep failing), or with an ops issue from the function.
**Why:** Since 3 Dec 2026 a slow text finishes after Auth hears it's on its way; if it then fails, the person sees the code screen and nothing arrives, and only the function's log says so.
**Context:** The owner's choice after the /review of PR #15 (3 Dec 2026): a later slice, so the sign-in fix reached testers sooner. An ops issue needs a service-role command, since `private.file_ops_issue` isn't reachable from Edge Functions.
**Effort:** S
**Priority:** P2
**Depends on:** Sentry (PLAN.md section 7), or a service-role command for ops issues

### A company whose only owner deletes their account
**What:** When a company's only owner deletes their account, hand the company to one of its admins (or ask the owner to name the next owner before the deletion goes through), with the notice it sends and its pgTAP cases.
**Why:** `delete_account` refuses only while the organisation has a contract awaiting signatures or active. Otherwise the owner's team row goes and the company is left with admins and no owner; with no admin either, nobody can change its profile, documents or team.
**Context:** Found while building combined slice 1 (3 Dec 2026). Which rule fits (the oldest admin takes over, the owner names someone, or the deletion waits) is the owner's choice.
**Effort:** S
**Priority:** P2
**Depends on:** the owner's choice of rule

### CAPTCHA on sign-in code requests
**What:** A CAPTCHA before Auth sends a code.
**Why:** Stops scripts draining the prepaid SMS balance.
**Context:** Needs `react-native-webview`, which D-NATIVE deferred on 1 Nov 2026. Per-number caps and the explicit SMS limit cover the invite-only pilot; add it before the marketplace opens, or sooner if foreign numbers bring abuse (Decision 1 allows them for workers too since 1 Nov 2026).
**Effort:** S
**Priority:** P2
**Depends on:** D-NATIVE; before slice 1.7b

### A clock a restart can't fool
**What:** A small local Expo module exposing Android's `SystemClock.elapsedRealtime()` and boot count.
**Why:** Closes the restart route around the clock checks (M4).
**Context:** D-NATIVE deferred it on 1 Nov 2026. The plan marks restart traces for the admin without holding them; build this if the review queue's "Marked" tab shows such marks.
**Effort:** M
**Priority:** P3
**Depends on:** D-NATIVE; pilot review data

### Offline captures from before a contract ended
**What:** Decide whether a check-in captured while its contract was active, but sent after the admin's `end_contract`, is taken (judged by its capture time against `ended_at`) or refused as now, and build the answer with its photos.
**Why:** `record_check_in` refuses any check-in on a contract that isn't active (`contract_not_live`), so a last offline day that syncs after the contract ends lands in "Not accepted" with its evidence.
**Context:** P3 step 3 (`supabase/migrations/20261121090300_check_ins.sql`). Section 5.10 judges windows by capture time but doesn't say what happens after a contract ends; P4 settles what an ended contract's last pay week counts. A capture's clock is the phone's, so a taken one still passes every time rule.
**Effort:** S
**Priority:** P2
**Depends on:** P4 (the last pay week of an ended contract)

### Materialised candidate table
**What:** Move matching scores to a materialised candidate table refreshed on change.
**Why:** On-read scoring costs more as the marketplace grows.
**Context:** Plan section 9.1 sets the trigger at about 10,000 published workers.
**Effort:** M
**Priority:** P4
**Depends on:** marketplace growth

### Git pushes with Claude Code's own token
**What:** Make `git push` in Claude Code's sessions use Claude Code's fine-grained token, which has no Workflows permission, or keep every secret out of GitHub while the repo is on GitHub Free.
**Why:** `git push` uses the owner's sign-in, so Claude Code can push workflow changes, and on GitHub Free a workflow on any pushed branch can read the repository's secrets.
**Context:** From `/ship`'s review (5 Nov 2026). With Claude Code's token, a push that changes `.github/workflows/` needs the owner, which matters whenever a slice adds a test file that CI must run.
**Effort:** S
**Priority:** P1
**Depends on:** before any secret goes into GitHub (the first planned is DX-19's Sentry token)

### R1: capture evidence the server can trust (P3 review, finding 14)
**What:** Clock anchors the server signs (an HMAC of the user and the time `server_time()` gives, checked with each capture), and Play Integrity, with App Attest on iOS, before the first real user.
**Why:** Every location and time fact comes from the phone. A worker who calls `record_check_in` directly, with the pin's coordinates and a made-up anchor, passes every rule.
**Context:** The adversarial review of P3 (24 Nov 2026). The worker's overview gives the pin's exact coordinates, for the check-in drawing. `/cso` weighs this with P3's other trust boundaries.
**Effort:** M
**Priority:** P1
**Depends on:** the app ID (now set) for Play Integrity; `/cso`

### R2: a project with no area has no location check before its pin (P3 review, finding 19)
**What:** Require an area when a project is made, or hold every check-in before the pin when a project has none.
**Why:** `record_check_in` skips the distance rule when `approx_point` is null, and `create_project` takes the area as optional.
**Context:** The app's project form asks for an area, so only a direct API call leaves it out.
**Effort:** S
**Priority:** P2
**Depends on:** nothing

### R3: a Storage 403 from an expired sign-in (P3 review, finding 24)
**What:** Tell a 403 caused by an expired token (refresh the session, then retry) from one caused by the 14-day clean-up (begin the photo again).
**Why:** Since the review, `photo_missing` begins a photo again with the same id, so a token 403 now begins it again with a growing wait (5 seconds doubling to 15 minutes) for up to 14 days instead of refreshing first.
**Context:** `features/outbox/transport.ts` maps every 403 to `photo_missing`.
**Effort:** S
**Priority:** P2
**Depends on:** nothing

### R4: check-ins before the working hours aren't marked (P3 review, finding 25)
**What:** Mark a check-in before `hours_start` "Outside working hours", as one after `hours_end` is.
**Why:** `private.working_hours_end()` looks at the end of the day only; SR-25 marks both sides.
**Context:** A crew that starts early would be marked every day, so the owner's view on early starts comes first.
**Effort:** S
**Priority:** P2
**Depends on:** the owner's view on early starts

### R5: an employer on their own crew reads their capture flags (P3 review, finding 26)
**What:** Hide a capture's flags from a viewer who is also its worker.
**Why:** `capture_flags_select` lets any member of the client's organisation read the project's flags, and ENG-2 keeps them from workers.
**Context:** Rare: it needs one person in both roles on one project.
**Effort:** S
**Priority:** P3
**Depends on:** nothing

### R6: a photo over 1 MB can't be sent (P3 review, finding 27)
**What:** Re-encode at a lower quality until the file is under 1 MiB, before it's saved.
**Why:** `begin_photo` refuses more than 1,048,576 bytes as `capture_invalid`, a final refusal.
**Context:** A 1600 px JPEG at quality 0.6 is usually 200 to 400 KB; measure on the reference phones once there's a development build.
**Effort:** S
**Priority:** P3
**Depends on:** a development build

### R7: the admin's review email under-counts (P3 review, finding 28)
**What:** Count the items that open after a window's email has gone in the next window's email.
**Why:** The email's upsert only updates while the email is still pending.
**Context:** `20261121090900_site_record_notices.sql`. The queue itself shows every item; only the email's count is short.
**Effort:** S
**Priority:** P3
**Depends on:** nothing

### The web QA build's location and camera stubs (P3 build sheet, step 5)
**What:** Build the dev-only stubs step 5 planned for the web QA build: a mocked location whose position and accuracy a tester can set, and a file input in place of the camera; the outbox's stand-ins already exist (`features/outbox/platform.ts`).
**Why:** Without them the web build reads the browser's own geolocation and camera, which gstack's headless browser can't grant, so P3's `/qa` (28 Nov 2026) used test shims injected into its pages and never saw the location and camera explainers or the phone's prompts.
**Context:** The owner chose to build them later (docs/DECISIONS.md, 28 Nov 2026). The shims are in that run's report (`.gstack/qa-reports/run-20261128T033757Z`). The state pages already show every screen's states with demo data.
**Effort:** S
**Priority:** P3
**Depends on:** the next slice that touches check-in or the camera

## Completed

### Team rows by role (section 8's site supervisor)
**What:** Narrow `org_members_select` so a site supervisor reads only their own team row, and the owner, admin and hiring manager read their organisation's rows, with a pgTAP case for a supervisor.
**Done in combined slice 1, 2026-12-03:** `20261203090000_organizations.sql` redefines `org_members_select` that way, and `28_organizations_test.sql` checks that a site supervisor reads only their own row.

### The area line repeats a town named like its district
**What:** After choosing Wa, the client's project screen, the Projects list and the form read "Wa, Wa, Upper West", because the GeoNames district is named Wa too (/qa ISSUE-001, low).
**Fixed by /design-review on phase-0-scaffold, 2026-11-20 (FINDING-001, da193e1, test fdb2f62):** `areaOf` in apps/mobile/src/features/projects/area.ts drops a district named like its place, and the search list's second line uses the same rule, so it reads "Wa, Upper West".

### The full local stack on Windows
**What:** `npx supabase start` stalled on the owner's Windows PC: the log collector (vector) couldn't reach Docker over TCP and restarted forever, so the edge functions, Studio and postgres-meta never started, and local phone sign-up failed (/qa ISSUE-003, medium).
**Fixed by /qa on phase-0-scaffold, 2026-11-19:** with the owner's choice (docs/DECISIONS.md), `[analytics] enabled = false` in `supabase/config.toml`. A plain `supabase start` now brings up every service the app uses; Studio has no local Logs page.
