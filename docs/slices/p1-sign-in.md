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
2. **The app's Supabase client.**
   - The environment is parsed with zod.
   - Supabase's Expo session storage, with its key in `expo-secure-store` (PLAN line 847; approved native modules, D-NATIVE).
   - Fixtures mode keeps working with no client.
   - The `Stack.Protected` guards.
3. **Sign-in screens.**
   - Screens: welcome and role choice; phone or email; the code; password and forgot password; 18+ and consents; sign-out; role switch.
   - New components: Input and OTPInput.
   - Every state goes on the state pages, with RNTL tests, `/qa` and `/design-review`.
4. **The `send-sms` Edge Function.**
   - Supabase's Send SMS hook, checked by its Standard Webhooks signature.
   - Arkesel, with Hubtel as the fallback (OPEN-4).
   - +233 numbers only, unless the international flag is on.
   - Deno tests in CI.
5. **The admin panel's shell.**
   - Admin sign-in, TOTP enrolment, the `aal2` checks and the admin claim hook.
   - A local and dev admin whose TOTP secret sits in an untracked env file (`npm run admin:totp`).
6. **The notification outbox.**
   - `notify-dispatch` with the push, SMS and email adapters.
   - Cron jobs that call Edge Functions put no reusable secret in pg_net's request queue (database review).
7. **`/cso`** on sign-in and the database foundation together, before PR #1 merges.

## Carried in from the database review (17 Nov 2026)

- The error-code registry in `packages/shared`: each code with its i18n key per audience. Refusal parameters hold ids, states and times only, because refusals reach the Postgres log.
- One real request through PostgREST once the first command exists, to show two things: the `x-request-id` survives Supabase's gateway and comes back, and `details` isn't dropped.
- CI fails when an RPC's signature changes in place (PLAN.md section 15).
- Whether pg_graphql stays on, given what it shows from the schemas on PostgREST's search path.

## What only the owner can do

- **An Arkesel account and its API key**, and the SMS sender ID registered with the networks. The sender ID is at most 11 characters; "WorkFlowPro" is planned, so it waits for the final name.
- **A Resend account for email.** Its sending domain waits for the domain purchase; until then, dev uses Supabase's built-in email.
- **Push credentials (Firebase).** They wait for the app ID.
- **Where the admin panel is hosted (OPEN-12).**

## Acceptance

- **Signing in:**
  - A crew member signs in with a phone code on a dev build.
  - The client abroad signs in with email and a password, after verifying the address.
  - Each one picks a role, confirms 18+ and gives the consents.
- **Managing the account:** signing out, switching role and deleting the account work. A deleted account leaves nothing personal behind.
- **The admin panel:** the admin signs in with a password and a TOTP code. Without the code, the panel shows no admin data.
- **Checks:** pgTAP, RNTL and Deno tests pass in CI, and `/review` and `/cso` are done.
