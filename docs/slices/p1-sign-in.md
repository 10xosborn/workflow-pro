# P1 Sign-in: build sheet

From PLAN.md section 16 (the pilot track's P1, taken from slice 1.1). This sheet sets the order, the tests and the acceptance; PLAN.md stays the authority on what each part does. Started 17 Nov 2026, after the database foundation (PR #1).

## Steps, in order

1. **Accounts in the database.**
   - Tables and functions: profiles (role, 18+ confirmation), consents, the new-user trigger, role switch, and account deletion that leaves nothing personal behind.
   - Access: RLS and explicit grants per sections 3 and 8. `service_role` is granted only where step 4 or 6 needs it.
   - Tests: pgTAP for every policy, and for every forbidden write.
   - Local and dev Auth:
     - phone and email on, with email confirmations required;
     - a stronger password rule, and secure password change;
     - test numbers with fixed codes in local and dev only, never reaching the hook.
   - Built (17 Nov 2026), in `supabase/migrations/20261117090000_accounts.sql`, tested by `supabase/tests/05_accounts_test.sql`:
     - `profiles`, `consents`, `admin_users` and `ops_issues`, each with RLS, one policy per role and command, and explicit grants. A test lists every table and column grant to the Data API roles, so an extra one fails CI. The service role has none yet.
     - Triggers on `auth.users`: a new user gets a profile, and a verified phone or email is copied into it. A failed copy files an ops issue instead of failing the sign-in. An Auth user deleted any other way still leaves an anonymised profile.
     - `switch_role` (the role choice after sign-in and the switch), `confirm_age`, and `delete_account` for the account-delete Edge Function.
     - `private.auth_is_admin()`, which needs the `wfp_admin` claim on an `aal2` session and a row in `admin_users`. Step 5's access-token hook adds the claim.
   - Choices made here:
     - The worker role needs a verified phone (`phone_required`), because SUPER_PROMPT 5.1 requires a phone code for every worker.
     - Each consent acceptance is its own row, with one live acceptance per kind and version (PLAN.md section 4.1, changed in place). A retried insert answers 23505, which the app treats as already recorded.
     - The minimum password is 10 characters, with letters and digits.
     - Locally, Auth accepts test numbers only while an SMS provider is on, so the local config has placeholder Twilio values until step 4 puts in the Send SMS hook.
   - Left for later slices: the profile's languages, area and home pin (with the worker profile and `places`), and withdrawing location or photo consent (with the settings screen).
2. **The app's Supabase client.**
   - The environment is parsed with zod.
   - Supabase's Expo session storage, with its key in `expo-secure-store` (PLAN line 847; approved native modules, D-NATIVE).
   - Fixtures mode keeps working with no client.
   - The `Stack.Protected` guards.
3. **Sign-in screens.**
   - Screens: welcome and role choice; phone or email; the code; password and forgot password; 18+ and consents; sign-out; role switch; account deletion.
   - Built in two passes (17 Nov 2026), so a working sign-in shows sooner:
     - **First pass, the phone path:**
       - Screens: welcome and role choice, the phone number, the code, setup (the role if the welcome pick didn't carry over, then 18+ and the two documents), the account screen with the role switch and sign-out, and the documents.
       - Parts: Input, OTPInput, ChoiceBlock, CheckRow, FormError and the Bond mark.
       - Each screen is in every state on `/__states/sign-in`.
       - The routes keep signed-out, mid-setup and set-up people apart with `Stack.Protected`.
     - **Second pass:**
       - Built: email and password, the email code, and forgot and reset password. The reset screen takes the code and the new password together.
       - Auth's emails come from `supabase/templates`: the confirmation code, the reset code, and a notice when a password changes.
       - Account deletion: a "Delete account" button on the account screen opens a screen that says what goes and what stays. If the sign-in is more than 10 minutes old, it asks for a fresh text code (or the password, for an email account) first. The welcome screen then says the account was deleted.
       - A first screenshot pass (17 Nov 2026) found and fixed a web-build crash, the browser's focus ring over field edges, and a stray code box.
       - `/design-review` (19 Nov 2026), all 62 states at 390×844: two findings, both fixed. A disabled button on the page lost its shape, because DESIGN.md gave it the page's own colour; with the owner's yes, disabled buttons now have a light `line` edge (DESIGN.md changed). And each agreement's "Read the..." link floated between rows; the agreements now stand further apart. Design score A- to A.
       - `/qa`, first live pass (19 Nov 2026) on the local stack, within one 15-minute browser budget. Pass: phone sign-in and setup, the role switch, sign out, deleting an account with a fresh sign-in, and signing in with a new number (which opens setup at the role question). Fixed: when Auth gave up on the send-sms hook after 5 seconds (`hook_timeout`), the app said "Something went wrong" instead of "The code couldn't be sent" (ISSUE-002; its browser recheck is still to run); and `npm run admin:local` failed after a local database reset (ISSUE-001). The full local stack stalled on Windows (ISSUE-003); with the owner's choice, local logs are off in `supabase/config.toml`, so a plain `supabase start` works. Report: `.gstack/qa-reports/run-20261119T130342Z/` (git-ignored).
       - `/qa`, second live pass (19 Nov 2026). Pass: the admin panel's password and authenticator sign-in, its ops issues page, the server-side idle sign-out (without the `wfp_admin_seen` cookie a request ends the session and lands on `/sign-in?idle=1`) and sign out; deleting an account whose sign-in is over 10 minutes old (it asks for a fresh code first); and email sign-up up to its emailed code (the address was confirmed). Fixed: auth-js 2.119 reports a 500-504 answer as a retryable error, and the app said "Needs signal" for all of them, including the send-sms hook's own refusals (ISSUE-004; its browser recheck is still to run). Report: `.gstack/qa-reports/run-20261119T140048Z/`.
       - `/qa`, third live pass (19 Nov 2026). Pass: both message fixes in the browser (a cold send-sms past Auth's 5 seconds and the warm hook's refusal both now show "The code couldn't be sent", so ISSUE-002 and ISSUE-004 are verified), and forgot and reset password end to end: the emailed code with the new password signs in, a wrong code and a short password are each refused with their own line while the screen keeps its state, and the new password signs in after a sign out. Health 89 to 92 (provisional). Report: `.gstack/qa-reports/run-20261119T144329Z/`. Live QA for P1 is done.
   - Email codes, not links: confirming an email and resetting a password both use a six-digit code from the email, so no deep link is needed before the app ID and domain exist.
   - The terms of use and the privacy notice are drafts. The app marks them as drafts until the owner approves the text (see What only the owner can do).
   - New components: Input and OTPInput.
   - Every state goes on the state pages, with RNTL tests, `/qa` and `/design-review`.
4. **The `send-sms` and `account-delete` Edge Functions.**
   - `send-sms`: Supabase's Send SMS hook, checked by its Standard Webhooks signature.
     - Arkesel, with Hubtel as the fallback (OPEN-4).
     - +233 numbers only, unless the international flag is on.
   - `account-delete` (PLAN.md section 7): checks the sign-in is under 10 minutes old, calls `delete_account`, then deletes the person's files and the Auth user.
   - Deno tests in CI.
   - Built (17 Nov 2026):
     - `send-sms`: Standard Webhooks signature (two secrets accepted while one is rotated), Ghana mobile numbers only, no code for a suspended account, a cap of 5 codes an hour per number (`take_rate_limit`, keyed by an HMAC of the number with the function's service key, so the stored key can't be turned back into the number), then each provider in turn with a 2.5-second limit each. It logs codes and provider ids, never a number or a code. (Changed 3 Dec 2026: Auth is answered within 0.75 seconds of the send starting, while a slower text finishes after, with 8 seconds for the provider, and each code is sent once however often Auth retries the hook. Auth's 5 seconds cover every attempt, and a cold start and a slow provider had passed them: a tester saw "The code couldn't be sent" while the codes still arrived.)
     - Fixed by the slice review (18 Nov 2026): Auth passes a hook's refusal to the app only from a 200 answer carrying the error object, so `send-sms` now answers that way, and the app shows each refusal's own line ("This account is suspended. Contact WorkFlow Pro." and the rest). It sends to the number Auth names for the code (`sms.phone`), the new one on a change of number.
     - Arkesel's v2 API, with its sandbox in dev. Hubtel, the fallback, joins when there's a Hubtel account; the provider list already tries each in turn.
     - `account-delete`: the sign-in time from the token's `amr` claim, then `delete_account`, then the Auth user, so a failure part-way leaves a profile a repeat finishes.
     - CI runs `deno check` and `deno test` on both functions. `supabase/config.toml` states each function's `verify_jwt`, and a script test fails on a missing or wrong one.
     - The local stack needs a hook secret before the CLI loads the config, so the database scripts create one per machine in the git-ignored `supabase/.env` and `supabase/functions/.env`.
5. **The admin panel's shell.**
   - Admin sign-in, TOTP enrolment, the `aal2` checks and the admin claim hook.
   - A local and dev admin whose TOTP secret sits in an untracked env file (`npm run admin:totp`).
   - Built (17 and 18 Nov 2026):
     - `custom_access_token_hook` adds `wfp_admin` for people in `admin_users`, removes it otherwise, and never fails a sign-in. pgTAP covers it.
     - The panel (Next.js): sign-in with a password, then the authenticator code, with setup of an authenticator the first time. The first page lists the open ops issues, read with the admin's own session, so the database decides what shows. Without the code there's no two-factor session, and nothing loads.
     - Security: `proxy.ts` sets a strict Content Security Policy with a fresh nonce on every response and refreshes the session. The session cookies are server-only (`httpOnly`), since the panel never calls Supabase from the browser. An admin is signed out after 30 minutes without activity, by the open tab and by the server: each request renews a 30-minute cookie, and a session that comes without it is ended, so closing the browser doesn't keep the panel open (fixed by the slice review).
     - Cache Components are off in the panel, because their prerendered shell can't carry a CSP nonce.
     - Next.js went from 16.4.4 to 16.4.6 for two moderate advisories, GHSA-mfr8-8qww-v76h and GHSA-vc7v-qv4w-wrv8. Both are cache leaks in `'use cache'`, which the panel doesn't use.
     - `npm run admin:local` makes the local admin; `npm run admin:totp` prints the code. CI builds the panel and tests its access rule.
   - End-to-end runs on the local stack (18 Nov 2026), in the browser:
     - The admin panel: the password, then the authenticator code, opens the ops issues. Before the code, the dashboard sends you back to the code step with nothing shown. A wrong code and a wrong password each get their line, and sign-out ends the session.
     - The app's web build: welcome, worker, test number 020 000 0001 and its code, setup (the role carried over, then the agreements), the account screen, then account deletion, which leaves the profile empty and the Auth user gone.
     - They found one bug, now fixed. Signed out, the app opened on "Unmatched Route": a guard that turns false falls back to the first open screen, and that was the sign-in group, which has no page. An always-open start page at `/` now sends each person on, and the account screen moved to `/account`.
6. **The notification outbox.**
   - `notify-dispatch` with the push, SMS and email adapters.
   - Cron jobs that call Edge Functions put no reusable secret in pg_net's request queue (database review).
   - Built (18 Nov 2026):
     - `notifications`: one row per notice, with ids only in its payload, a dedupe key, and a delivery status per channel. Quiet hours run in each person's own time zone, from 21:00 to 06:00 by default; critical notices and admin alerts ignore them. Admins get email, never push.
     - `push_tokens`, with `register_push_token` (moving a phone's token to whoever signs in) and `remove_push_token`. The app's push sign-up waits for the app ID (Firebase), and account deletion drops a person's tokens and unread notices.
     - `job_runs`, which each run writes with its counts.
     - The every-minute job `notify_dispatch` calls `notify-dispatch` only when notices are due, with a token that works once, for two minutes. The functions' URL comes from Vault (`functions_url`), never a migration. A pgTAP test reads pg_net's own queue to check the call carries nothing else.
     - `notify-dispatch` claims due notices (`claim_notifications`), sends each channel through Expo push, Arkesel or Resend, and reports back (`report_notification`). A failed channel is retried twice more, and a critical SMS that fails for good files an ops issue. It drops push tokens Expo no longer knows.
     - Fixed by the slice review (18 Nov 2026), from PLAN.md section 6: `notify-dispatch` answers as soon as it has claimed, and sends after answering. Each notice and each channel is handled on its own, so one that throws or can't be reported holds up no other. A claim that lapses a third time fails its channels for good instead of sending again. Notices it has no time to start inside their claim go back to the queue untried, with their attempt returned.
     - `housekeeping_purge`, daily at 03:30 (section 6): rate-limit windows after a day, read notices after 90 days and unread ones after 180, and job runs after 90 days. The rest of PLAN's list joins it with the slices that add those tables.
     - The first real notice: an ops issue emails each admin at once, at most once a minute.
   - Waiting on the owner: real push (Firebase, with the app ID), real SMS (the sender ID) and real email (Resend's sending domain). Until then each channel reports failed, so nothing is dropped silently.
   - For the owner, per environment: put the functions' base URL in Vault as `functions_url` (for dev, `https://<project-ref>.supabase.co/functions/v1`), once the functions are deployed there.
7. **`/cso`** on sign-in and the database foundation together, before PR #1 merges. It checks that Auth's audit log is off on each hosted project (below).
   - Ran 18 Nov 2026 (static, run `1794987409887-6451c04ac2662db0`): partial, because its secret, dependency and workflow scanners need Docker images that weren't set up, and the dev PC was short of memory. They run in a second pass.
   - One supported finding, medium: the admin panel signs in from its own server, so Supabase Auth counts every sign-in attempt, an attacker's included, against one limit for that server's address (30 per 5 minutes). Once the panel is hosted, anyone could keep the admin locked out. TOTP still guards the account itself. The repair goes with the hosting decision (OPEN-12, below).
   - No other supported findings in the assessed scope: RLS and grants, the three Edge Functions' caller checks, the Auth hooks, the admin panel's CSP, cookies and two-factor checks, and the app's session storage.

## Carried in from the database review (17 Nov 2026)

- The error-code registry in `packages/shared`: each code with its i18n key per audience. Refusal parameters hold ids, states and times only, because refusals reach the Postgres log.
  - Done: `packages/shared/src/refusals.ts`. The app's typecheck ties each code to its line, and a script test keeps the list in step with the codes the migrations send.
- One real request through PostgREST once the first command exists, to show two things: the `x-request-id` survives Supabase's gateway and comes back, and `details` isn't dropped.
  - Done (18 Nov 2026, local stack): `switch_role` with no role, sent with `x-request-id: req-check-7F3K`, answered 400 `role_required`, with the same id in the response header and in `details`, which arrived intact.
- CI fails when an RPC's signature changes in place (PLAN.md section 15).
  - Done: `scripts/rpc-signatures.mjs` compares the generated types' functions with the base branch's on every pull request, and fails on a change or a removal with the fix "add `<name>_v2`".
- Whether pg_graphql stays on, given what it shows from the schemas on PostgREST's search path.
  - Settled (18 Nov 2026): it stays off. It isn't enabled locally, the GraphQL endpoint answers "pg_graphql extension is not enabled", and the app uses PostgREST only. A pgTAP test fails if a migration turns it on. On each hosted project, check it's off under Database, Extensions.

## What only the owner can do

- **An Arkesel account and its API key**, and the SMS sender ID registered with the networks. The sender ID is at most 11 characters; it's "KRAFT" for now (the owner, 24 Nov 2026), registered in Arkesel before real texts go out.
- **Turning on the Send SMS hook in the hosted dev project.** In the dashboard (Authentication, Hooks), point Send SMS at the `send-sms` function. Supabase then shows the hook secret. Put these in the project's Edge Function secrets: `SEND_SMS_HOOK_SECRETS` (that secret), `ARKESEL_API_KEY`, `SMS_SENDER_ID`, and `ARKESEL_SANDBOX` set to `true` until real texts should go out. None of these goes in a file, the repo, GitHub or the app.
- **A Resend account for email.** Its sending domain waits for the domain purchase; until then, dev uses Supabase's built-in email.
- **Push credentials (Firebase).** They wait for the app ID.
- **Where the admin panel is hosted (OPEN-12),** with an access layer in front of it that only the team passes, such as Cloudflare Access or the host's IP allowlist. `/cso` found that the panel's sign-in attempts all share one Supabase limit, so without that layer anyone could keep the admin locked out (step 7).
- **Auth's audit log, on each hosted project.** In the dashboard, Authentication, then Audit Logs under Configuration, turn off "Write audit logs to the database". Auth otherwise keeps a row for every sign-in and token refresh with the person's phone or email and IP address, and deleting an account leaves those rows. With it off, the events go only to Supabase's own logs, which the plan keeps for a day (Free) or a week (Pro). Rows already written stay until deleted, which for dev means clearing `auth.audit_log_entries` once (decided 18 Nov 2026; `/cso` checks it).
- **The terms of use and the privacy notice.** Drafts are in the app's strings (`legal.terms.*` and `legal.privacy.*` in `apps/mobile/src/i18n/en-GB.json`). They say only what the plan has decided. The owner approves or changes them, with a lawyer's view or Data Protection Commission registration (PLAN.md section 13), before P5; then `documentsAreDrafts` in `apps/mobile/src/features/account/legal.ts` turns off the draft notice.

## Acceptance

- **Signing in:**
  - A crew member signs in with a phone code on a dev build.
  - The client abroad signs in with email and a password, after verifying the address.
  - Each one picks a role, confirms 18+ and gives the consents.
- **Managing the account:** signing out, switching role and deleting the account work. A deleted account leaves nothing personal behind.
- **The admin panel:** the admin signs in with a password and a TOTP code. Without the code, the panel shows no admin data.
- **Checks:** pgTAP, RNTL and Deno tests pass in CI, and `/review` and `/cso` are done.
