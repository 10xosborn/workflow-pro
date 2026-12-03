# WorkFlow Pro: Super Prompt for Claude Code

> **Updated on 23 Nov 2026** (the owner, `docs/DECISIONS.md`): the app's name is **Kraphtsmen** (`kraphtsmen.com`), and its app ID is `com.kraphtsmen.app` (OPEN-10). It's built for a software company that will publish it for employers and workers across Ghana, on the Play Store first. Employers can pay in the app or outside it (OPEN-8). "WorkFlow Pro" below is the working name.

> **Build this with gstack.** Every phase runs through gstack's sprint (Think → Plan → Build → Review → Test → Ship → Reflect), using the owner's fork of gstack. Don't skip the planning, review or QA skills to save time; they are how this project stays honest.

**Read this whole file before doing anything. Then do Step 0 (section 1) and stop to report.**

- **Owner:** Osborn Tulasi, GitHub `10xosborn`.
- **Dev machine:** Windows 11. The project folder is currently `C:\Users\10xosborn\SWE\Workflow Pro - Mobile App`.
- **Test devices:** one Android phone. No Mac, no iPhone and no Apple Developer account yet.
- **What we're building:** a cross-platform mobile app (iOS + Android, one codebase, Expo) plus a small web admin panel, from scratch.

---

## 0. How to read and use this file

| Tag | Meaning |
|---|---|
| **LOCKED** | Decided with the owner. Don't reopen it. |
| **DEFAULT** | The current best proposal. You may improve it during `/plan-eng-review` or `/plan-design-review`, but present each change to the owner as a decision. Never change it silently. |
| **OPEN** | Not decided yet. Ask the owner before the phase that needs it, with your recommendation first. Section 13 lists them. |

**How to ask the owner questions:** at most 4 at a time, each with tappable options (AskUserQuestion), your recommendation first, and a one-line reason. Record every answer in `docs/DECISIONS.md` (date, question, answer, consequence).

**About the HTML mockups:** six HTML files were drafted by a teammate to show the idea. They move to `docs/mockups/` in Step 0.
- **Use them for WHAT the app does:** flows, fields and data.
- **Never use them for HOW it looks or works.** Don't copy their markup, layouts, gradients, emoji, colors, copy, numbers or fake behaviour. They are mockups with hard-coded data, invented statistics and buttons that only show "coming soon".
- **The real app has real logic behind every screen.**

---

## 1. Step 0: environment, gstack, skills, repo (do first, then stop and report)

### 1.1 Check the toolchain (use Git Bash)
Report what's present and what's missing, with install commands. Don't install system software without asking.
- `git`, GitHub CLI `gh` (logged in as `10xosborn`)
- Node.js: Expo SDK 58 requires **22.13+, 24.3+ or 26+** (odd-numbered releases aren't supported)
- Bun ≥ 1.0 (gstack needs it; on Windows gstack also needs Node on PATH)
- Python 3 (the ui-ux-pro-max skill's search script uses it)
- EAS CLI (`npm i -g eas-cli`, then `eas login`)
- Optional: Android Studio + the JDK version React Native requires, for local Android builds (EAS cloud builds don't need them). Docker Desktop, only if we run Supabase locally; otherwise we use a hosted Supabase dev project.

### 1.2 Install gstack from the owner's fork (not upstream)
```bash
git clone --single-branch --depth 1 https://github.com/10xosborn/gstack.git ~/.claude/skills/gstack
cd ~/.claude/skills/gstack && ./setup --no-prefix
```
- **Windows:** run this in Git Bash (or WSL), with both `bun` and `node` on PATH. Without Windows Developer Mode, setup copies files instead of symlinking, so re-run `./setup` after every `git pull` of gstack.
- **Telemetry:** gstack asks about it on first run. Ask the owner; the default answer is off.
- **Check it worked:** restart Claude Code and confirm these skills exist: `/office-hours`, `/autoplan`, `/plan-ceo-review`, `/plan-design-review`, `/plan-eng-review`, `/design-consultation`, `/review`, `/qa`, `/qa-only`, `/design-review`, `/cso`, `/investigate`, `/ship`, `/document-release`, `/retro`, `/careful`, `/freeze`, `/guard`, `/learn`, `/browse`.
- **gstack skills that don't apply here:**
  - `/ios-qa`, `/ios-fix`, `/ios-design-review`, `/ios-clean`, `/ios-sync`: they drive native Swift apps on a Mac.
  - `/design-html`: outputs web HTML, not React Native.
  - `/land-and-deploy`, `/canary`, `/benchmark`: built for web deploys. They're usable later for the admin panel only.
  - `/codex`: optional, and needs the Codex CLI.

### 1.3 Install the owner's UI skills
- **mobile-app-ui-design:**
  ```bash
  git clone https://github.com/10xosborn/mobile-app-ui-design ~/.claude/skills/mobile-app-ui-design
  ```
- **ui-ux-pro-max** (inside Claude Code; needs Python 3):
  ```
  /plugin marketplace add 10xosborn/ui-ux-pro-max-skill
  /plugin install ui-ux-pro-max@ui-ux-pro-max-skill
  ```
  Always ask it for **React Native** guidance (it supports a React Native stack).
- **material-3 (optional):** `https://github.com/10xosborn/material-3-skill`. Use it only for Android interaction conventions (back behaviour, ripple, system bars). Our brand look overrides Material defaults.
- **Do not use gsap-skills.** GSAP is for the web DOM; this app animates with Reanimated.

### 1.4 Repo setup (LOCKED repo choice, DEFAULT location)
1. **Location:** create the repo at `C:\dev\workflow-pro`, a short path with no spaces. React Native and Gradle builds on Windows break on long paths and paths with spaces, so the current folder name isn't safe.
2. **Copy files in:**
   - Copy `SUPER_PROMPT.md` and `CLAUDE.md` from the current folder.
   - Copy the six mockups into `docs/mockups/worker/` and `docs/mockups/employer/`, keeping their original file names (table in section 3.3).
   - Leave the original folder untouched.
3. **GitHub:** create the **private** repo `10xosborn/workflow-pro` with `gh repo create`, and push `main`.
4. **Attribution (LOCKED, owner credit only):**
   - Create `.claude/settings.json` in the repo containing `{"attribution": {"commit": "", "pr": "", "sessionUrl": false}}`, and commit it.
   - Add a `commit-msg` git hook that strips any `Co-Authored-By:` line naming Claude or Anthropic.
   - PR bodies made by `/ship` must not contain "Generated with Claude Code", robot emoji or session links.
   - Commits are authored only as the owner's git identity.
5. **Tell the owner to restart Claude Code from `C:\dev\workflow-pro`**, and continue there.

**Report after Step 0:** tools found or missing, gstack version, skills visible, repo URL, and anything that failed. Then wait for the owner's go-ahead to start Phase 0.

---

## 2. Product brief (LOCKED unless marked)

**WorkFlow Pro** is a two-sided app for Ghana's building and home trades, and the metal, wood and vehicle work around them. (Widened from "Ghana's construction industry" with the owner's yes, 3 Dec 2026: docs/DECISIONS.md.)

- **Workers** find verified jobs near them. Trades: masons, electricians, plumbers, carpenters, tilers, welders, steel fixers ("steel benders"), surveyors, painters and general labourers; plasterers, roofers, POP ceiling fixers, glaziers, aluminium fabricators and scaffolders; AC and fridge technicians, solar installers, CCTV and satellite installers and cleaners; mechanics, auto electricians, sprayers, vulcanisers, metal fabricators and furniture makers; and more as the taxonomy grows.
- **Employers** post jobs and hire verified workers. They can be registered companies or individuals such as homeowners and small contractors.
- **Both sides run the whole engagement inside the app:**
  - offer and negotiation in chat
  - digital contract with e-signatures
  - on-site GPS check-ins, progress photos and issue reports
  - milestone or pay-period approvals
  - **real Mobile Money payments through Paystack**
  - ratings both ways

| Decision | Answer |
|---|---|
| App name | **WorkFlow Pro** (the mockups' "BuildConnect" and "FindWork" are dropped) |
| App structure | **One app, two roles.** The user picks worker or employer at sign-up. One person may hold both roles and switch in settings. Tabs change by role. |
| Platforms | iOS + Android from one Expo codebase. A web build exists **only for QA** and is not shipped. The admin panel is a separate web app. |
| Market and locale | Ghana. Currency GHS. Phone numbers +233. English (en-GB spelling: labour, mobilisation). Every string goes through i18n so **Twi** can be added later without code changes. |
| Backend | **Supabase** |
| Payments | **Live via Paystack**: MoMo and card collection from employers, MoMo payouts to workers. Use Paystack test mode until the compliance gate in section 13 is cleared. |
| Pay model | **The employer picks per job:** daily rate, monthly salary, or a fixed price split into milestones. The contract follows that choice. |
| Platform fee | **Split between employer and worker.** DEFAULT 1% + 1%. Admin can change the rates; they're frozen per contract. |
| No reply on submitted work | Reminders on day 1 and day 3, then **auto-approval with payment release on day 7** unless the employer has asked for changes or a dispute is open. An extra "will auto-approve tomorrow" warning on day 6 is DEFAULT. |
| Verification | **The owner's team reviews documents in a web admin panel.** |
| Sign-in | **Phone + SMS code, email + password, Google.** Sign in with Apple is added for iOS: App Store guideline 4.8 requires an equivalent privacy-focused login whenever Google sign-in is offered, and Sign in with Apple meets it. |
| Employers | **Companies and individuals.** Individuals verify with Ghana Card + selfie. Companies also add registration, TIN and the director's ID. |
| Build order | **Three phases** (section 11) |
| Look | Palette option **C: blue frame, orange actions** (section 6). Authentic and hand-crafted, with no AI-style icons, layouts or copy. |

### 2.1 Who it's for
- **Workers:** often on mid/low-end Android phones, sometimes on patchy mobile data, comfortable with WhatsApp and MoMo, with varied reading comfort in English. Design for big tap targets, plain words, and photos over paragraphs.
- **Employers:**
  - HR or site managers at construction firms, managing several sites and workers
  - homeowners hiring one or two tradespeople

### 2.2 The promise (what the welcome screen may honestly say)
- Find verified jobs near you, and know the terms before you start.
- Get paid on time to your MoMo, with the money set aside before work begins.
- Build a work record that follows you: reviews, completed jobs, certificates.

**No invented claims anywhere.** No "Ghana's #1", no "3x more offers", no "paid within 2 hours".

---

## 3. What the mockups got wrong, and what we do instead

### 3.1 Contradictions resolved
| Mockups show | We build |
|---|---|
| Three names: WorkFlow Pro, BuildConnect, FindWork | WorkFlow Pro (LOCKED) |
| Three themes: orange (worker sign-up), teal (worker feed/journey), purple (all employer screens) | One palette, option C (LOCKED). Purple and teal-as-brand are gone. |
| Daily rate at sign-up, monthly pay on jobs, "monthly rate" contract paid as 4 milestones totalling GHS 14,600 for a 6-month job | The pay basis is chosen per job (daily / monthly / fixed-price milestones). Amounts always reconcile: milestones sum to the fixed price, and pay periods follow the rate × time worked. (LOCKED) |
| Separate "Apply now" and "Submit your rate" buttons | One **Apply** sheet with an optional proposed rate (DEFAULT) |
| Employer "Hire Now" vs worker "Express interest" | One flow: apply → shortlist → **offer** → counter/accept → contract → both sign (DEFAULT) |
| 2% fee taken from the worker only | Split fee, 1% + 1% DEFAULT, shown as line items (LOCKED split) |
| "Escrow", "released within 2 hours" | Real Paystack statuses only, no promised times (LOCKED) |
| One worker per project dashboard | A project (site) holds many contracts (DEFAULT) |
| Company-only verification | Companies and individuals (LOCKED) |
| Google Workspace + LinkedIn sign-up | Phone OTP, email + password, Google, plus Apple on iOS (LOCKED) |
| "Our AI is matching you", 96% everywhere | A documented scoring formula (section 5.4) with visible reasons. No "AI" wording anywhere. (LOCKED) |
| "Market rate for masons: GHS 150–250/day" | Shown only when computed from real accepted rates (n ≥ 10 for that trade and region); hidden otherwise (DEFAULT) |
| About a dozen "coming soon" buttons and fake loading toasts | Every visible control works, or it isn't shown (LOCKED) |

### 3.2 What reads as AI-made: banned in this app (LOCKED)
- **Emoji anywhere in the UI**, including icons, toasts, notifications, empty states and buttons.
- Gradient headers, decorative blurred circles, glassmorphism, shimmer bars, confetti, rocket and sparkle imagery.
- Every card built from the same "tag pills + progress bar + three dots of meta" recipe.
- Fake precision and fake social proof (96%, "3x more", random review counts).
- "AI", "smart", "magic" or "perfect match" wording.
- Generic stock illustrations; random pastel avatar backgrounds.
- `console.log` noise, placeholder toasts, and dead buttons.
- Light-grey text on colour, like the welcome screen's grey on orange at 1.2:1 contrast.

### 3.3 What to take from each mockup
| File (original name) → new location | Use it for | Ignore |
|---|---|---|
| `construction_worker_mobile_app.html` → `docs/mockups/worker/` | Worker sign-up steps and fields; the profile summary contents | Orange gradient headers, emoji trade icons, "AI matching" copy, invented stats |
| `construction-worker-mobile.html` → `docs/mockups/worker/` | Job feed: tabs, filters, job card contents, job detail sections, notification types | Teal palette, the separate bid box (merged into Apply), emoji |
| `construction-flow-mobile.html` → `docs/mockups/worker/` | The engagement journey (Match → Chat → Contract → Work → Pay → Rate), contract fields, payout breakdown, rating criteria | Purple sign button, inconsistent pay math, success animations |
| `employer-mobile-app.html` → `docs/mockups/employer/` | Employer setup steps and fields, the job listing builder, the publish preview | Purple palette, LinkedIn sign-up, console noise |
| `employer-candidate-review.html` → `docs/mockups/employer/` | Candidate list, filters, candidate card contents, candidate profile sections | Random review counts; "Hire Now" (it becomes "Make offer") |
| `employer-management-dashboard.html` → `docs/mockups/employer/` | Project dashboard tabs, milestone approval, payment release, activity log, worker performance | Single-worker assumption, hard-coded numbers |

---

## 4. Roles, permissions and the core journey

### 4.1 Roles (DEFAULT)
- **Worker:** an individual tradesperson.
- **Employer organisation:** type `company` or `individual`. Individuals get a one-person organisation automatically, so the data model stays the same. Team roles inside a company:

| Action | Owner | Admin | Hiring manager | Site supervisor |
|---|---|---|---|---|
| Edit organisation profile and verification | ✓ | ✓ | – | – |
| Invite or remove team members | ✓ | ✓ | – | – |
| Create projects and post or edit jobs | ✓ | ✓ | ✓ | – |
| Review candidates, chat, make offers | ✓ | ✓ | ✓ | view only |
| Sign contracts for the organisation | ✓ | ✓ | – | – |
| Confirm check-ins, review progress, request changes | ✓ | ✓ | ✓ | ✓ |
| Fund payments, approve work, release money | ✓ | ✓ | – | – |

- **Admin (owner's team):** web panel only. Reviews verifications, moderates, resolves disputes, sees the payments ledger, and changes settings.

### 4.2 Navigation (DEFAULT; confirm in `/plan-design-review`)
- **Worker tabs:** Jobs · My work · Messages · Earnings · Profile
- **Employer tabs:** Hiring · Projects · Messages · Payments · Account
- Role switch lives in Profile/Account. Switching to employer for the first time starts employer setup.

### 4.3 State machines (DEFAULT; `/plan-eng-review` must diagram them and list every transition, actor and notification)
- **Job:**
  - `draft → open → paused ↔ open → filled | closed | expired`
  - Publishing requires an approved employer verification (see OPEN-1).
  - Urgent jobs have an `apply_by` deadline.
- **Application:**
  - Main path: `applied → viewed → shortlisted → offered → (countered ↔ offered) → accepted → hired`
  - Side exits: `declined | withdrawn | not_selected | expired`
- **Offer:** versioned terms. Each counter creates a new version. Terms count as agreed only when both sides accept the same version.
- **Contract:** `draft → awaiting_signatures → active → completed | terminated | disputed`
- **Payment item** (one per milestone or pay period):
  - Main path: `scheduled → awaiting_funding → funded → in_progress → submitted → approved (manual | auto) → paying_out → paid`
  - Side paths:
    - `submitted → changes_requested → submitted`
    - any funded state `→ disputed → resolved (release | partial | refund)`
    - `cancelled` (for an unfunded item)
    - `refunded`
- **Payout:** `pending → success | failed → retrying | needs_worker_action` (for example, a wrong MoMo number)

### 4.4 The journey in one line
Employer posts a job → workers see it ranked by match → worker applies with a rate → employer shortlists and chats → employer makes an offer → counter or accept → contract generated → both sign (draw or type signature + SMS code) → employer funds the first payment item → worker checks in on site, uploads progress photos and reports issues → worker submits the milestone (or the pay period closes with a timesheet) → employer approves (or the day-7 auto-approval kicks in) → Paystack pays the worker's MoMo → repeat → contract completes → both rate each other.

---

## 5. Feature spec

### 5.1 Sign-in and accounts (LOCKED methods, DEFAULT details)
- **Methods:**
  - Phone + SMS code: required for every worker, and for every employer before signing or paying.
  - Email + password, with email verification.
  - Google.
  - Sign in with Apple on iOS, before App Store submission.
- **Phone input:** accept `024 123 4567` style and convert it to E.164.
- **Age:** workers confirm they are 18 or older (trade work can be hazardous); ID checks back this up.
- **Sessions:** stored securely. Follow Supabase's recommended secure storage approach for Expo; SecureStore has size limits.
- **SMS codes and alerts:** sent through a Supabase Auth **Send SMS hook** with a provider that delivers well in Ghana and supports a registered sender ID (OPEN-4).
- **Also required:** sign-out, a change-phone flow (re-verify), and **in-app account deletion** (an App Store and Play requirement; personal data is anonymised and contract/payment records kept per OPEN-9).

### 5.2 Worker onboarding (5 steps, from the mockup, made real)
1. **Account:** name, phone (code), optional email, area/town with a map pin (used for distance), terms and privacy acceptance.
2. **Trade and skills:**
   - primary trade, up to 2 secondary trades
   - skills from the trade taxonomy, plus custom skills (admin-reviewable)
   - years of experience
   - optional work history: role, company or project, years, town
   - languages spoken (English, Twi, Ga, Ewe, Hausa, Fante, Dagbani, Other)
3. **Verification:**
   - Ghana Card or passport (front and back photos)
   - trade certificates (NVTI, site safety card, others; optional expiry date)
   - a live selfie taken in the camera, not picked from the gallery
   - Each document shows `pending / approved / rejected (reason)`. "Verify later" is allowed; some jobs require verification to apply.
4. **Availability:**
   - working days
   - job types (full-time, contract, day labour)
   - expected daily rate (GHS) and an optional monthly expectation
   - travel radius (km)
   - start availability
   - notes (for example, has own tools)
5. **Review and publish:** profile preview, completeness meter (an honest % of fields filled), then publish.

**Worker profile:** own and public views, with:
- verification badges, trades, skills, experience, work history
- ratings with counts and reviews
- completed jobs count
- portfolio photos (optional)
- an availability toggle: "Available now" / "Busy until …"

### 5.3 Employer setup (6 steps, from the mockup, made real)
1. **Account:** company or individual, name, phone (code), email, password or Google.
2. **Profile:**
   - Company: logo, name, industry, size, registered address + map pin, website, description, typical project types.
   - Individual: display name, town, short note.
3. **Verification:**
   - Company: business registration certificate, TIN, the director/authorised signatory's Ghana Card, and optional extra documents (insurance, licences).
   - Individual: Ghana Card + selfie.
   - The mockup's "proof of payment capability" (bank statement) is **not required** (DEFAULT), because every payment item is funded before work starts.
   - Review takes 24–48h. Drafting is allowed meanwhile; publishing follows OPEN-1.
4. **Team (companies only):** invite members by phone or email with a role (section 4.1), and set notification preferences.
5. **First project and first job** (can be skipped).
6. **Review and publish**, with a real "eligible workers" preview (section 5.4).

**Projects (sites):**
- name, address, map pin, geofence radius (DEFAULT 200 m), start/end dates, site supervisor
- an optional GhanaPost GPS digital address text field
- Jobs belong to a project.

### 5.4 Matching (DEFAULT formula: computed in Postgres with PostGIS, explainable, no "AI")
**Hard filters.** A worker who fails one isn't ranked. If they open the job anyway, they see exactly why they can't apply.
- The worker's primary or secondary trade matches the job's trade.
- The site is within the worker's travel radius (worker-side feed).
- Required certificates are approved, or pending (apply allowed, flagged "pending review").
- Identity is verified, if the job requires it.

**Score, 0–100, as a weighted sum:**
| Factor | Weight | How it's scored |
|---|---|---|
| Skills fit | 35 | required skills the worker has ÷ required skills |
| Distance | 20 | 1.0 if ≤ 5 km, then linear down to 0.2 at the worker's radius |
| Availability | 20 | start-date fit (1.0 if available by the start date; 0.5 if within 7 days after; else 0) × overlap between the worker's days and the job's working days |
| Pay fit | 10 | 1.0 if the worker's expectation is within the job range, decaying as it goes over the range. Compare like with like: daily vs daily; for monthly jobs use the worker's monthly expectation, or daily × the job's working days per month. For fixed-price jobs, skip this factor and reweight the others. |
| Track record | 15 | Bayesian-smoothed rating (prior 4.0, weight 3) plus completion rate. **New workers get the prior, not a penalty.** |

- **Show the score with its top 3 reasons and any gaps**, for example "Has 4 of 5 skills · 4.2 km away · Free from 28 Apr · No site safety card".
- **Employer-side bars** (the mockup's three bars, computed honestly): Skills fit · Availability · Track record. Track record reads "New on WorkFlow Pro" instead of a fake %.
- **Publish preview:** "N workers match your requirements and are within their travel range" (a real count), plus the top 5.
- **Recalculation:** recompute on profile or job change. Snapshot the score and its breakdown onto each application.
- **Tuning:** weights live in a settings table so the admin can tune them. Unit-test the formula.

### 5.5 Jobs: posting, feed, details, applying
**Posting** (fields from the mockup, plus what was missing):
- title; trade (from a single shared taxonomy; the mockups disagreed between 4 and 8 trades)
- contract type: full-time / contract / day labour
- **pay basis:** daily / monthly / fixed. Pay range, plus visibility: show / hide / "on request".
- start date; duration or end date; positions (count); shift pattern; working days and hours
- project/site; skills required
- requirements: minimum years, required certificates, verified identity
- benefits and allowances (transport, site allowance, meals, accommodation, overtime)
- description; urgent flag + apply-by deadline
- **payment plan:**
  - fixed-price jobs: milestones (title, description, due date, amount). **They must sum exactly to the price.**
  - daily/monthly jobs: pay period (weekly or monthly) and payday.
- Draft, duplicate, pause, close. Material edits to an open job notify applicants.

**Worker feed (Jobs tab):**
- Ranked by match, with filter chips and a filter sheet: trade, job type, pay basis, distance, minimum pay, urgent only.
- Job cards show:
  - title, employer name + verified tick, area and distance, pay with its basis, start date, duration
  - positions open, number of applicants
  - match score with its top reasons
  - urgent countdown
  - save
- Saved jobs and job alerts (at most N per day, with quiet hours).

**Job detail:**
- about the employer, with **objective reliability stats** once there's enough data (for example "Approves work in about 2 days", "Paid 18 of 18 items")
- requirements, responsibilities, pay and benefits, the payment plan (milestones or pay periods)
- location map and distance, schedule
- Apply · Save · Share (share text + store link until public links exist, OPEN-13)

**Apply sheet** (replaces "Apply now" + "Submit your rate"):
- proposed rate, prefilled; shows "within the employer's range" or "above range"
- start-date confirmation
- short message (voice notes per OPEN-3)
- certificates attached automatically from the profile

**Applied:** status timeline per application, and withdraw.

### 5.6 Candidates, offers and chat
**Employer, per job:** tabs All / Top matches / Shortlisted / Messaged. Sort by best match, nearest, lowest rate, highest rating or newest.
- **Candidate card:**
  - identity + verified tick, trade · years, distance
  - score with the three bars
  - proposed rate, availability, completed jobs
  - application message
  - actions: **Shortlist · Message · Make offer**
- **Candidate profile:**
  - certificates (with verification state)
  - work history, languages
  - real reviews from past employers
  - portfolio
- **Invite to apply:** for top matches who haven't applied. Rate-limited, one invite per job.

**Offer:** a structured terms form, sent into the chat as an offer card:
- pay basis and amount, allowances
- start date, duration or end date, working days and hours
- payment plan (milestones or pay periods); site
- special terms; platform fee lines

The worker can **Accept / Counter / Decline**. Counter creates a new version. When both accept the same version → contract.

**Chat** (Supabase Realtime):
- One thread per application, between the worker and the employer organisation. Team members reply under their own name.
- Message types: text, photos, PDFs, offer cards, and system events (signed, funded, submitted, paid).
- Read receipts, push notifications, and an offline send queue.
- **Report and block** (a store requirement for user-generated content).
- Phone numbers stay hidden until a contract is signed (OPEN-2). After that, show tap-to-call.

### 5.7 Contracts and e-signature
- **Generated from the agreed offer version** using a plain-language en-GB template. It covers:
  - parties, role, site, dates, pay basis and amounts, allowances
  - the payment plan, and **funding before work on each item**
  - approval and **day-7 auto-approval**, changes and disputes
  - termination and notice (unfunded items are cancelled; funded but unworked items are refunded)
  - the fee split, conduct and site safety, data use, and Ghanaian law
  - The template needs a lawyer's review before launch (OPEN-7).
- **Signing:** review → draw a signature or type the full name → confirm with an SMS code.
- **Each signature records:** signer, method, UTC time, device and app version, IP (captured by an Edge Function), and the **SHA-256 hash of the exact document**.
- **After both sign:** an Edge Function renders the final PDF with signatures and an audit page, stores it privately, and both parties can view, download or share it.
- **Contract timeline screen:** every event in order (the mockup's "Timeline" and "Docs" tabs, made real).

### 5.8 Work tracking
- **Check-in / check-out:**
  - foreground location only, with accuracy recorded
  - inside the project geofence → normal; outside → allowed but flagged with the distance
  - optional photo at check-in if the employer requires it
  - **Offline:** saved locally with the original time and location, synced later, and marked "synced later".
- **Timesheets:** built from check-ins (days and hours) and used for daily-rate pay periods.
- **Progress photos:**
  - compressed before upload; personal metadata removed
  - captioned and timestamped
  - attached to a day or a milestone
- **Issues:**
  - types: materials delay, safety, site access, payment, other
  - description, photos, open/resolved state, and replies from both sides
- **Submitting work:**
  - Fixed price: the worker submits a milestone with a note and photos.
  - Wages: the pay period closes and its timesheet summary is submitted automatically.
- **Approval:**
  - The employer (owner or admin) approves, or **requests changes with a required reason**.
  - A site supervisor can "confirm on site" but can't release money.
  - Reminders on day 1 and day 3, a warning on day 6, auto-approval on day 7.
  - Requesting changes stops the clock; resubmitting restarts it. An open dispute stops it.
- **Progress %:**
  - fixed-price jobs: value approved ÷ total
  - wage jobs: time elapsed ÷ duration
  - **Never a made-up "62% complete".**

### 5.9 Payments with Paystack (LOCKED provider; DEFAULT flow; real money only after the compliance gate)
**Funding:**
- The employer funds each payment item **before work on it starts**.
  - Fixed price: milestone 1 when the contract activates; each next milestone when the previous one is approved (or several at once).
  - Wages: each pay period at its start, for the scheduled days × rate, or the monthly salary, plus allowances.
- Payment methods: MoMo (MTN, Telecel, AirtelTigo) and cards via Paystack.
- For MoMo, prefer Paystack's direct mobile-money charge: the employer approves the prompt on their phone. Fall back to hosted checkout (in-app browser) for cards. **Confirm current Paystack Ghana APIs in `/plan-eng-review`.**

**Holding and release:**
- Funds are held until approval, then a **Paystack Transfer** sends the worker's share to their MoMo (recipient type `mobile_money`).
- Fees: **employer pays amount + employer fee; worker receives amount − worker fee.** DEFAULT 1% each, frozen on the contract. Show the breakdown everywhere, for example: employer pays GHS 4,545.00, worker receives GHS 4,455.00, platform keeps GHS 90.00.
- Who pays Paystack's own processing and transfer fees is OPEN-5.
- Unused or over-funded amounts (unworked days, cancelled items) are **refunded** through Paystack's refund API.

**Payout account:**
- The worker adds a MoMo number + network. The network is suggested from the number, but the worker confirms it, because numbers can be ported.
- Changing it requires an SMS code.
- Check that the account name matches the worker's verified name wherever Paystack supports name resolution; flag mismatches to admin.

**Server side:**
- All Paystack calls run **only in Supabase Edge Functions**. Secret keys never reach the app.
- Webhooks are verified with the `x-paystack-signature` HMAC.
- Every operation is idempotent (reference keys).
- A **double-entry ledger** table records money movements.
- A daily reconciliation job checks the ledger against Paystack.
- Failed transfers retry, then ask the worker to fix their details.

**Display and money math:**
- Money is stored as **integer pesewas**. Fees round half-up to the pesewa.
- Format as "GHS 4,410" (whole amounts) or "GHS 4,410.50".
- Receipts (PDF) for both parties; a payment history; CSV export for employers.

**Disputes:**
- Either party can dispute a submitted or approved-but-unpaid item. The money stays held.
- Admin resolves it (release / partial / refund) with an audit trail.

**Design for a fallback:** wrap the provider in an adapter and use feature flags. If holding funds turns out not to be allowed (OPEN-8), the flow must be able to switch to "employer pays at approval", where auto-approval becomes enforced reminders plus a dispute.

### 5.10 Ratings and reviews
- After a contract completes or ends, both sides rate within 14 days.
- **Double-blind:** ratings are revealed when both have submitted, or when the 14 days are up.
- **Worker rates the employer on:** payment on time, site conditions and safety, communication, fair treatment, plus would work again (yes/no) and an optional review.
- **Employer rates the worker on:** quality of work, punctuality, communication, safety on site, leadership (supervisory roles only), plus would rehire and an optional review.
- **Display:** averages with counts ("4.8 · 12 reviews"). Ranking uses smoothed values. Reviews can be reported, and admin can hide abuse.
- A "Recommended for rehire" badge appears only from real would-rehire answers.

### 5.11 Notifications
- **Channels:** push (Expo push), an in-app inbox, and SMS only for critical events: codes, offer received, contract to sign, payment sent, payout failed, and optional urgent-job alerts.
- **Settings:** preferences per type and channel; quiet hours 21:00–06:00 except critical events.
- **Worker events:**
  - new matching jobs (batched), urgent job nearby, **invited to apply**
  - profile viewed by an employer (optional, batched)
  - application viewed, shortlisted
  - offer or counter received, contract ready to sign, signed
  - **item funded (safe to start)**, changes requested, approved, auto-approval
  - payment sent, payout failed
  - document approved/rejected, new message, review received
- **Employer events:**
  - new application
  - offer accepted/countered/declined, contract signed
  - optional check-in alerts, work submitted
  - review reminders (day 1, day 3, day 6), item auto-approved
  - issue reported, funding due, payment receipt
  - verification result, new message, review received
  - optional **weekly hiring digest by email** (from the mockup's team settings; needs a transactional email provider, see OPEN-4)

### 5.12 Screens the mockups never drew (design them from scratch)
- **Entry and account:** welcome and role choice, sign-in, code entry, forgot password, change phone, role switch
- **Worker profile:** own and public profile, edit profile, documents centre, payout account
- **Messaging and contracts:** messages inbox, chat thread, offer/counter sheets, contract viewer and signing, contract timeline, documents list
- **Money:** earnings (worker); payments (employer), including funding checkout and receipts
- **Employer:** projects list and project detail (multi-worker)
- **General:** notifications centre (both roles), settings, help and support (FAQ + contact), delete account
- **States:** **loading, empty, error and offline states for every list and screen**

### 5.13 Admin web panel (desktop web)
- **Verification queue:** documents shown through short-lived signed URLs; approve or reject with reason templates; history.
- **Users and organisations:** search, view, suspend.
- **Moderation:** reported jobs, messages and reviews.
- **Disputes:** a case view with the contract, chat log, photos, check-ins and payment items; resolution actions call the payment functions.
- **Payments ledger:** funding, holds, transfers, refunds, failures and retries, fee revenue; CSV export.
- **Settings:** fee rates, auto-approval days (7), reminder days (1, 3, 6), default geofence (200 m), matching weights, trade and skill taxonomy, document types.
- **Audit log** of every admin action.

---

## 6. Design direction

### 6.1 Palette: option C, "blue frame, orange actions" (LOCKED roles; DEFAULT shades)
| Token | Hex | Role |
|---|---|---|
| `blue` | `#004E89` | **The frame:** app bars and headers, verified badges, links, info and "in review" states, progress meters. White text on it is 8.6:1. |
| `blue.pressed` | derive (~`#003A66`) | Pressed and active states |
| `blue.tint` | derive (~`#E6EEF6`) | Pending/info pill backgrounds, with `blue` text |
| `orange` | `#FF6B35` | **Actions:** primary buttons, selected chips, urgent tags, the main FAB. **Text on orange is always ink `#111111` (6.7:1).** White on orange is 2.8:1, which is banned. |
| `orange.strong` | `#E85A2A` | Thin orange elements on white (tab indicators, borders, small icons) need 3:1, and `#FF6B35` on white is only 2.8:1. Also the pressed state of orange buttons. |
| `green` | `#1D9E75` | **Money and success:** paid, approved, available. Fills and icons; large text only. |
| `green.text` | `#0F6E56` | Money amounts and success text on white (6.2:1) |
| `ink` | `#111111` | Text and icons |
| `ink.secondary` | pick ≥ 4.5:1 on white | Secondary text. The mockups' `#7F8C8D` is only 3.5:1. |
| `white` | `#FFFFFF` | Backgrounds and cards |
| `surface.alt`, `line` | light neutrals | Grouping and dividers |
| `red` | pick, ≥ 4.5:1 | **Errors and destructive actions only** |

**Rules:**
- **60/30/10:** about 60% white/neutral, 30% blue, 10% orange.
- **Orange never appears as text on white.**
- Green means money or success, and nothing else.
- **No purple, and no amber/yellow "pending".** Pending and in-review use the blue tint plus an icon plus a label.
- Colour is never the only signal.
- Dark mode is not in v1, but structure the tokens so it can be added.

### 6.2 Character (DEFAULT; finalise in `/design-consultation`)
- **Feel:** a site-signage clarity, not a SaaS dashboard. Bold labels, generous spacing, high contrast. Black on orange reads like safety signage on a construction site, and that's the point.
- **Typography:**
  - Choose a sturdy sans with character, for example the **Barlow** family (inspired by highway and road signage) for headings, with a highly legible body face.
  - Avoid the default-AI combination of Inter + emoji + gradients.
  - At most 4 type sizes and 2 weights per screen.
  - Support font scaling up to 200% without broken layouts.
- **Icons:**
  - **One** icon family at one weight (for example Phosphor Bold or Tabler).
  - Plus **8–12 custom-drawn trade glyphs**: trowel, wrench, hand saw, rebar, level/tripod, paint roller, wheelbarrow, light bulb/conduit, and so on.
  - SVG, consistent stroke and grid.
- **Imagery:**
  - Real photos from users (avatars, site and portfolio photos).
  - Initials avatars on neutral backgrounds.
  - No stock illustrations.
- **Layout:**
  - 8-point grid; touch targets of at least 48 dp; primary actions in the thumb zone.
  - Bottom sheets for filters and actions.
  - No nested cards. Lists over grids for dense data.
- **Motion:**
  - 150–250 ms, purposeful only (sheet, press, reorder).
  - Reanimated.
  - Respect the system "reduce motion" setting.
- **Copy:**
  - plain en-GB, short sentences, Ghana context (GHS, km, +233)
  - verbs on buttons ("Make offer", "Fund milestone", "Approve and pay")
  - no hype
- **Every screen has loading (skeleton), empty (with a useful action), error (with retry) and offline (cached data + banner) states.**

### 6.3 How the design gets made
- `/design-consultation` produces `DESIGN.md`. It must contain:
  - tokens with contrast ratios
  - the type scale, spacing, radii and elevation
  - the icon family, plus a list of custom glyphs to draw
  - the component inventory: AppBar, TabBar, Button, Chip, Card, ListItem, StatusPill, Money, MatchMeter, Stepper/Timeline, BottomSheet, Input, OTPInput, Avatar, Banner, Toast, EmptyState, Skeleton
  - motion rules and copy voice
  - this anti-slop list
- Use the **mobile-app-ui-design** and **ui-ux-pro-max** (React Native) skills as references.
- `/design-shotgun` is optional, for exploring 2–3 hero screens (it needs an image-generation API key). Final screens are always built as real React Native screens and judged in the web build at 390×844 and on the owner's Android phone.
- Run `/plan-design-review` before building each phase's screens, and `/design-review` after.

---

## 7. Tech stack and architecture (DEFAULT unless marked)

### 7.1 Mobile app
- **Expo SDK 58** (released 15 Oct 2026; React Native 0.88). Start with `npx create-expo-app@latest --template default@sdk-58`, or whatever Expo's docs say on the day.
  - Use **development builds** (`expo-dev-client`, EAS Build) from day one. The app needs camera, location, maps and push, and Expo Go for SDK 58 hasn't reached the stores yet.
  - Don't target Expo Go.
- **Check the docs before writing code.** Before using any Expo or library API, check the current docs (Context7 MCP if available, otherwise docs.expo.dev). SDK 58 reworked parts of Expo Router, changed web defaults, and requires newer Node.
- **Core:** TypeScript strict; **Expo Router** (typed routes, route groups per role).
- **Data and state:**
  - TanStack Query, with offline persistence for read-heavy screens and a mutation queue for check-ins, photos and messages
  - Zustand for UI/session state
  - react-hook-form + zod, with **schemas shared with the backend**
- **UI:** our own component library on design tokens. **No React Native Paper, NativeBase or UI-kit look.** Pick the styling approach in the eng review: StyleSheet + tokens, or Unistyles.
- **Libraries:**
  - Reanimated, Gesture Handler, FlashList, expo-image, react-native-svg
  - expo-location, expo-camera / expo-image-picker, expo-image-manipulator, expo-document-picker
  - expo-notifications, expo-secure-store, expo-localization + i18next
  - expo-web-browser, expo-sharing, expo-haptics, expo-updates
  - expo-apple-authentication (iOS); a Google sign-in library
  - maps: `expo-maps` or `react-native-maps` (Google Maps on Android needs an API key; decide in the eng review)
  - @sentry/react-native
- **Web build for QA only:** every screen must render in Expo web at 390×844 so gstack `/qa`, `/browse` and `/design-review` can test it.
  - Native-only modules get web stubs: a static map placeholder, a file input instead of the camera, a mocked location.
  - Not deployed publicly.

### 7.2 Backend (Supabase, LOCKED)
- **Postgres + PostGIS** for distance; **pg_cron** for reminders, auto-approval and reconciliation; **Realtime** for chat and status updates; **Storage**; **Edge Functions** (Deno) for payments, webhooks, PDFs, notifications and SMS.
- **Auth:** phone, email, Google and Apple providers, the Send SMS hook, and an admin role as a JWT custom claim.
- **Database discipline:**
  - migrations in the repo; generated TypeScript types
  - **RLS on every table**
  - a seed script for local/dev only, clearly separated from production
- **Environments:** `dev` and `prod` Supabase projects (plus local if Docker works); EAS profiles `development`, `preview`, `production`; EAS Update channels to match.

### 7.3 Admin panel
- Next.js (App Router) + Supabase SSR auth with an admin role check. Server actions call Edge Functions.
- Hosting: Vercel or similar (OPEN-12).

### 7.4 Repo layout (DEFAULT)
```
workflow-pro/
  apps/mobile/        Expo app: app/ (routes: (auth), (worker), (employer)), src/{components,features,lib,theme,i18n}
  apps/admin/         Next.js admin panel
  packages/shared/    zod schemas, generated DB types, money + phone + matching utils, constants
  supabase/           migrations/, functions/, tests/ (pgTAP), seed.sql
  docs/               mockups/, PLAN.md, DECISIONS.md
  DESIGN.md  CLAUDE.md  SUPER_PROMPT.md  .claude/settings.json
```
Use the package manager and workspace setup Expo's monorepo guide recommends for SDK 58.

### 7.5 Data model (DEFAULT; `/plan-eng-review` finalises it with keys, indexes and RLS)
| Area | Tables |
|---|---|
| People and organisations | `profiles` (role flags, active role, name, phone, location point, languages) · `worker_profiles` · `work_history` · `organizations` (company / individual) · `org_members` (role) · `documents` (owner, type, file path, status, reviewer, reason, expiry) |
| Taxonomy and settings | `trades` · `skills` · `settings` (fees, timers, weights, geofence) |
| Jobs | `projects` (site point, geofence radius) · `jobs` · `job_requirements` · `job_payment_plan` (milestone template / pay period rules) · `saved_jobs` · `job_alerts` |
| Hiring | `applications` (proposed rate, score snapshot JSON) · `invites` · `threads` · `messages` · `offers` (versioned terms JSON) |
| Contracts and work | `contracts` (agreed terms snapshot, fee rates, document hash, PDF path) · `signatures` · `payment_items` (milestone or pay period, amount, state, due dates, timers) · `submissions` · `check_ins` · `timesheets` · `photos` · `issues` · `disputes` |
| Money | `payments` (funding) · `payouts` · `refunds` · `ledger_entries` (double-entry) · `payout_accounts` |
| Trust and comms | `ratings` · `reports` · `blocks` · `notifications` · `push_tokens` · `notification_prefs` · `audit_log` (append-only) |

**Privacy by default:** don't store ID numbers in v1. ID images live in a private bucket, visible only to the owner and admins, and are deleted after the retention period (OPEN-9).

### 7.6 Security and privacy (LOCKED rules)
- **RLS on every table**, with tests per role: a worker can't read other workers' documents; team members see only their own organisation; only contract parties see that contract's photos and check-ins.
- **Private buckets:** `documents`, `contracts`, `site-photos`, `chat-media` (short-lived signed URLs). Public: `avatars`, `logos`.
- **Secrets:** the service role key and Paystack secret key exist only in Edge Functions and CI secrets. Never put them in the app bundle or in logs.
- **No personal data in logs or Sentry** (phone numbers, IDs, locations).
- **Rate limits:** codes, applications, invites, messages.
- **Location:** only at check-in; no background tracking.
- **Compliance before launch:** Ghana's Data Protection Act, 2012 (Act 843) registration and a privacy policy (OPEN-9).
- Run `/cso` at the end of Phase 1 (auth + RLS) and before any real money moves (Phase 3).

---

## 8. Quality bars (apply to every phase)
- **Tests:**
  - **Unit:** matching formula; money math (fees, rounding, totals, refunds); every state machine; pay-period and timer logic; phone normalisation.
  - **Database:** pgTAP tests for RLS per role, constraints (milestones must sum to the price), and ledger invariants (it always balances).
  - **Component:** React Native Testing Library for the critical forms (sign-up, apply, offer, sign, submit, approve).
  - **End to end:** **Maestro** flows on Android for each phase's acceptance path.
- **gstack loop:**
  - `/review` on every branch.
  - `/qa` against the Expo web build at 390×844 after UI changes; it adds regression tests for fixes.
  - `/design-review` for visual polish.
  - `/investigate` for any bug that isn't obvious; no fixes without a root cause.
  - `/careful` or `/guard` when touching migrations or payments.
  - `/learn` to keep project learnings.
- **Accessibility:** WCAG AA contrast, screen-reader labels on every control, 48 dp targets, 200% font scaling.
- **Performance:**
  - Cold start under 3 s on the owner's Android phone, and under an emulator profile with 2–3 GB RAM.
  - Smooth 60 fps feed scrolling.
  - Photos under ~200 KB after compression.
  - Watch bundle size.
- **Offline:** the feed and contract screens work from cache; check-ins, photos and messages queue and sync.
- **i18n:** no hard-coded strings; no sentence concatenation; plural rules handled.
- **No mock data in production paths.** Demo data lives only in the seed script and dev builds.

---

## 9. How the owner tests (Windows + Android phone)
- **Android:** EAS `development` build → install the APK on the phone (QR or link) → run `npx expo start --dev-client` (tunnel is the default in SDK 58). Local `npx expo run:android` is optional and needs Android Studio.
- **iOS:** not testable yet; no Mac, iPhone or Apple account. Keep iOS parity anyway:
  - permission texts in the app config
  - safe areas, platform-specific details
  - Sign in with Apple wired up behind a flag
  - Once the owner has an Apple Developer account ($99/year) and an iPhone, use EAS Build → TestFlight.
- **Web QA build:** `npx expo start --web` → gstack `/qa http://localhost:8081` at mobile viewport.
- **Payments:** Paystack **test mode** with test MoMo/card details until the compliance gate is cleared.
- Write all of this up in `README.md` as copy-paste steps for a Windows user.

---

## 10. Build process with gstack (per feature slice)
1. **Plan:**
   - `/autoplan` for anything large, or the specific `/plan-*-review` for smaller slices.
   - Answer the review questions from this file; ask the owner only what isn't covered.
2. **Build:** in small vertical slices (DB → API/RLS → UI → tests).
3. **Review:** `/review` (fix the ASK items with the owner's approval).
4. **Test:**
   - `/qa` on the web build, Maestro on Android, unit and database tests green.
   - `/design-review` for screens.
5. **Ship:** `/ship` (PR with tests and docs; **no Claude attribution**). `/document-release` keeps the docs current.
6. **Phase end:** `/cso` where required, then `/retro`.

**Never, without the owner's explicit go-ahead:**
- switch Paystack to live keys
- submit to a store
- change the app ID
- delete data
- change a LOCKED decision
- add a dependency with native code outside the stack above

---

## 11. Phases and acceptance criteria

### Phase 0: Plan and scaffold (no feature code)
1. **`/office-hours`:** use sections 2–6 as the input. Answer its forcing questions from this file and ask the owner only about the gaps. It produces the design doc.
2. **`/design-consultation`:** produces `DESIGN.md` per section 6. Show 3 hero screens in the web build:
   - worker job feed
   - employer candidate list
   - the worker's active-contract screen
3. **`/autoplan`:** CEO review in **HOLD SCOPE** mode (the owner set the scope; list expansion ideas separately for later), then design and engineering reviews. Output:
   - `docs/PLAN.md`: architecture, data model, state machine diagrams, RLS matrix, Edge Function list, test matrix, phase task lists, risks
   - `docs/DECISIONS.md`
4. **Scaffold:**
   - monorepo; Expo app with a dev client
   - EAS project; Supabase dev project; CI (lint, typecheck, tests)
   - web QA build
   - dev build installed on the owner's Android phone
   - README steps

**Gate:** the owner approves `PLAN.md`, `DESIGN.md` and the 3 hero screens.

### Phase 1: Accounts, profiles, jobs, applying, chat
**Scope:**
- **Accounts:** auth (phone code, email + password, Google), role choice and switch, account deletion.
- **Worker:** onboarding, profile, documents upload.
- **Employer:** onboarding (company and individual), team invites, projects.
- **Admin v1:** verification queue, users/organisations, taxonomy, settings.
- **Jobs:** posting (all three pay bases; milestone sums enforced), drafts and the publishing gate, urgent jobs.
- **Matching:** the matching function, then feed, filters, job detail, saved jobs, alerts.
- **Hiring:** apply sheet and Applied tab; employer candidate list, profile, shortlist, invite.
- **Chat:** text, photos, PDFs, report/block.
- **Notifications** for all of the above.

**Accept when, on the Android phone:**
1. A new worker signs up with a phone code, completes the profile and uploads a Ghana Card.
2. An admin approves it in the web panel.
3. An individual employer signs up, gets verified, creates a project and posts a daily-rate job.
4. The worker sees the job ranked with honest reasons and applies with a rate.
5. The employer shortlists and they chat in real time.
6. Also required: RLS tests pass, `/review` is clean, `/qa` passes, and `/cso` has no high findings.

### Phase 2: Offers, contracts, e-sign, work tracking (no money yet)
**Scope:**
- Offer and counter-offer cards, and agreed terms.
- Contract generation + PDF; signing with draw/type + SMS code; audit trail.
- Contract timeline and documents.
- Project dashboard (multi-worker): overview, workers, items, activity log (exportable), photos, issues, worker contact details (after signing).
- Check-in/out with geofence and an offline queue; timesheets; progress photos; issues.
- Payment items and their states up to approval, with reminders and **day-7 auto-approval** via pg_cron. Statuses only; no money moves yet.
- Voice notes if OPEN-3 says Phase 2.

**Accept when:**
1. A contract runs from offer to signed.
2. The PDF hash verifies.
3. An offline check-in syncs with its original time.
4. A milestone goes submitted → changes requested → resubmitted → auto-approved after a simulated 7 days.
5. A pay period closes with a correct timesheet.

### Phase 3: Payments, ratings, release prep
**Scope:**
- **Payments:**
  - payout account; funding (MoMo/card)
  - holds and the ledger; release on approval or auto-approval; transfers; retries; refunds
  - receipts; earnings (worker) and payments (employer) screens; CSV export
  - fee split
  - disputes with admin resolution
- **Ratings:** double-blind ratings, reviews and the rehire badge.
- **Admin:** disputes, ledger, fees, reports.
- **Release prep:**
  - Sign in with Apple; privacy policy and terms pages
  - store listings, icon, splash
  - EAS production builds; Google Play internal testing
  - iOS only once an Apple account exists
- `/cso` focused on payments, then full `/qa` regression, `/document-release` and `/retro`.

**Accept when, in Paystack TEST mode:**
1. The employer funds a milestone with test MoMo.
2. The worker submits; auto-approval after a simulated 7 days triggers a transfer.
3. The ledger balances.
4. Receipts show the 1% + 1% split correctly.
5. A refund for a cancelled item works.
6. A failed transfer retries and then asks the worker to fix their details.
7. The **compliance gate checklist** (OPEN-8) is written up for the owner.

---

## 12. Ghana specifics to get right
- **Phones:**
  - E.164 `+233` storage, with local input formats accepted.
  - MoMo networks: MTN, Telecel, AirtelTigo. Suggest the network from the prefix and let the user confirm.
- **Money:** GHS; pesewas internally; "GHS 4,200" display.
- **Locale:** dates like "28 Apr 2026"; time zone GMT (UTC+0, no daylight saving); en-GB spelling.
- **Documents:** Ghana Card, passport, NVTI certificates, site safety cards, business registration, TIN.
- **Addresses:** a map pin plus town/area, with an optional GhanaPost GPS digital address.
- **Trade names people actually use:** for example "steel bender" alongside "steel fixer". Keep the taxonomy editable by admin.
- **Networks and devices:** expect slow or expensive data. Compress images, cache aggressively, and avoid heavy animations and large bundles.

---

## 13. OPEN decisions (ask before the phase that needs them; recommended default in brackets)
1. **Publishing gate:** must employers be verified before a job goes live? [Yes. The app promises workers verified employers.]
2. **Contact details:** hide phone numbers until a contract is signed? [Yes]
3. **Voice notes in chat** (many workers prefer speaking)? [Phase 2]
4. **SMS and email providers:** SMS for codes and alerts with a Ghana sender ID, plus transactional email for receipts and digests. [Compare Ghanaian SMS providers vs Twilio in the eng review (price, delivery, sender-ID registration); pick any reputable transactional email service]
5. **Paystack's own fees:** who absorbs processing and transfer fees? [Employer sees processing as a separate line; the platform absorbs payout transfer fees from its 2%]
6. **Exact fee rates** shown on contracts? [1% worker + 1% employer]
7. **Contract template legal review** by a Ghanaian lawyer, including the e-signature approach. [Required before launch]
8. **Payments compliance gate (BLOCKER before live money):**
   - confirm with Paystack, and ideally a Ghanaian lawyer, that collecting employer funds and paying out on approval is allowed for the business's Paystack account, under the Payment Systems and Services Act, 2019 (Act 987)
   - the business registration needed for a live Paystack Ghana account
   - the settlement/balance configuration that holding funds requires
   - the tax treatment of fees
9. **Data protection and retention:** Data Protection Commission registration (Act 843), the privacy policy, how long to keep ID images, and what account deletion keeps (contracts and payment records). [Ask before Phase 3]
10. **App ID** (Android package / iOS bundle ID): reverse-DNS of a domain the owner controls; it can't change after release. [Ask in Phase 0]
11. **Store name check:** is "WorkFlow Pro" available on Google Play and the App Store, and free of trademark conflicts? [Check in Phase 0]
12. **Hosting** for the admin panel, plus the maps and geocoding provider and its billing. [Eng review]
13. **Public share links** for jobs and profiles (needs a small website)? [Later]
14. **Minimum Android version and low-end device target.** [Eng review, based on SDK 58's minimums]

---

## 14. Reporting back
**After Step 0 and after every phase, report:**
- what shipped (with PR links)
- screenshots: web build at 390×844 + Android phone
- test results; `/review`, `/qa` and `/cso` outcomes
- anything that deviates from this file, and why
- the next OPEN decisions (as ≤4 tappable questions)

**Keep `docs/DECISIONS.md` and `README.md` current.**

---

## 15. CLAUDE.md
The owner's folder already contains a `CLAUDE.md` with the standing rules and the gstack section. Keep it at the repo root and keep it current, and don't duplicate this file inside it.
