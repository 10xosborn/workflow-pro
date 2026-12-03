# Kraphtsmen

A two-sided mobile app for Ghana's construction industry. Workers find verified jobs near them. Employers post jobs and hire verified workers. Both run the whole engagement in the app: offer, contract, site check-ins, approvals, Mobile Money payments through Paystack, and ratings.

One Expo codebase for Android and iOS, a Supabase backend and a small web admin panel.

**Status:** built so far, on a local Supabase stack and in the browser's QA build:
- sign-in;
- a client's project with its crew;
- the site record (check-ins, photo spots, the spot camera and the admin's review queue);
- the worker's profile (its four steps, the Profile tab, the portrait and the card employers see);
- the worker's documents (ID, live selfie and certificates, with their badges) and the admin's verification queue, which stay closed until the owner opens ID uploads.

Next come the rest of the marketplace (verification, jobs, matching, applying and chat), then offers, signed contracts and approvals, then in-app payments, ratings and the Play Store release. Employers will be able to pay in the app or outside it.

- [SUPER_PROMPT.md](SUPER_PROMPT.md): product, design, stack, phases and open decisions
- [CLAUDE.md](CLAUDE.md): standing rules for Claude Code
- [docs/DECISIONS.md](docs/DECISIONS.md): the owner's answers, with dates
- [docs/mockups/](docs/mockups/): a teammate's HTML mockups. They show what the app does, never how it looks.

## See the screens (Tier 0)

You need Git and Node 22.13+ or 24.3+ (npm comes with it). No accounts, Docker or phone. The repository is public, so cloning needs no GitHub account.

```bash
git clone -c core.longpaths=true https://github.com/10xosborn/workflow-pro.git
cd workflow-pro
npm ci
npm run web:fixtures
```

Your browser opens on the state pages: every screen in each of its states, filled with invented people and sample site photos. Open a state to see that screen; its buttons move the demo on. If another program is using port 8081, Expo offers the next free port. Press Ctrl+C in the terminal to stop.

## Checks

- `npm test`: the unit tests.
- `npm run typecheck`: TypeScript, for every workspace.
- `npm run release:check`: exports the app for the web as a release build, and fails if it no longer bundles or if a dev-only file (the demo data and the state pages, in `apps/mobile/src/dev`) went into it. Takes about two minutes.

CI runs all three on every pull request, and runs Tier 0 (`npm ci`, `npm run release:check`, `npm test`) on Windows too.

## The database (Tier 1)

You need Docker Desktop running. These commands work on a local database on your PC only; none of them touches the hosted Supabase projects.

```bash
npm run db:start    # local Postgres, with supabase/migrations applied
npm run db:test     # the pgTAP tests in supabase/tests
npm run gen:types   # after a migration: the TypeScript types in packages/shared
```

`npm run db:reset` rebuilds the local database from `supabase/migrations` and `supabase/seed.sql`. `npm run db:test` first installs a test version of the database clock (`supabase/test-setup/app_now.sql`), which tests shift to check time-based rules; it never goes into a migration. CI runs the same tests on every pull request, with `supabase db lint` and Supabase's security and performance advisors.

### Signing in locally

1. Run `npm run db:start` once. Along with the database, it makes this PC's local hook secret, in `supabase/.env` and `supabase/functions/.env` (both git-ignored), which the CLI needs before it starts. Then stop it with `npx supabase stop` (the data stays) and start the whole local stack with `npx supabase start` (Docker Desktop running): while `db:start`'s database is still up, `npx supabase start` starts nothing else, and lists the other services as stopped. Run `npx supabase status` to check.
2. Copy `apps/mobile/.env.example` to `apps/mobile/.env.local`. Fill in the API URL and the publishable key from the status output. On a phone, use this PC's address on your Wi-Fi network instead of `127.0.0.1`.
3. Sign in with a test number from `supabase/config.toml` (`[auth.sms.test_otp]`), such as `020 000 0001`, and its fixed code. Local Auth sends no SMS.
4. Email sign-in sends a six-digit code by email. Locally, the emails land in the local mail viewer at http://127.0.0.1:54324 instead of a real inbox.

### The admin panel locally

With the local stack up:

1. `npm run admin:local` makes a local admin with a password and an authenticator factor. It keeps their details in `supabase/.env.admin` and writes the panel's settings to `apps/admin/.env.local`; git ignores both.
2. `npm run dev -w @workflow-pro/admin` starts the panel at http://localhost:3000.
3. Sign in with the email and password from `supabase/.env.admin`. `npm run admin:totp` prints the current six-digit code for the second step.
4. The Projects page's crew invite texts end with the install page's address once `WFP_INSTALL_URL` (an `https://` address, read on the panel's server) is set. Until the install page exists, leave it unset; the panel then says the link is still to come.

## The hosted dev project

Phone builds talk to the hosted Supabase project `kraphtsmen-dev`. It's on Supabase's Free plan, which pauses a project after a week without use, so resume it from its dashboard page before testing on a phone. Production is a separate project, set up at release; nothing here touches it.

This PC's Supabase CLI is linked to the dev project only. The owner links it once, in their own terminal:

```bash
npx supabase login
npx supabase link --project-ref <the dev project's Reference ID>
```

Then, from the repo root:

- **The database:** `npx supabase db push --linked --dry-run` lists the migrations the project doesn't have yet; without `--dry-run`, the command applies them.
- **The Edge Functions:** `npx supabase functions deploy --use-api`.
- **The sign-in settings:** `npm run dev:config` shows how the project differs from `supabase/config.toml`, and changes nothing. `npm run dev:config -- --push` applies the file, asking before each part. Both leave out what only the local stack uses; `scripts/lib/hosted-config.mjs` lists those parts, with the reasons. On the Free plan, Supabase refuses new email texts until the project sends email through its own SMTP server, and refuses the rest of the sign-in settings with them, so set up SMTP (below) before the first push.

ID uploads are open on the hosted projects since 3 Dec 2026, when the owner confirmed the data-protection steps (the privacy notice and terms of use approved, and the Data Protection Commission steps done). The migration `20261203080000_open_id_uploads.sql` turned `id_uploads_open` on, so dev and production open the same way; a migration setting it back to false would close every upload at once.

A few settings are made on the dashboard, because they hold secrets or Supabase makes them there:

- **Edge Functions → Secrets:** `ARKESEL_API_KEY`, `SMS_SENDER_ID` (`KRAFT`), `RESEND_API_KEY`, `EMAIL_FROM` (`Kraphtsmen <no-reply@mail.kraphtsmen.com>`) and `SEND_SMS_HOOK_SECRETS`. Leave `ARKESEL_SANDBOX` unset, so codes go out as real texts. `INSTALL_URL` is optional: set it to the page people install the app from, and team invites to someone without an account carry it; without it, they say to install the app.
- **Authentication → Auth Hooks:** the Send SMS hook, over HTTPS, to the project's `/functions/v1/send-sms`. Supabase makes the hook's secret; copy it into `SEND_SMS_HOOK_SECRETS`.
- **Authentication → Sign In / Providers → Phone:** SMS OTP Expiry `600` seconds. Supabase's default is 60, so a code that arrives late is already dead when it's typed, and the app says it doesn't match. `supabase/config.toml` has no setting for it. Each new code still cancels the one before.
- **Authentication → Emails → SMTP Settings:** Resend (host `smtp.resend.com`, port 465, user `resend`, the Resend API key as the password), sending as `no-reply@mail.kraphtsmen.com` with the name Kraphtsmen, once that domain shows Verified in Resend.
- **SQL Editor, once:** `select vault.create_secret('https://<ref>.supabase.co/functions/v1', 'functions_url');`, with the project's Reference ID for `<ref>`, so the scheduled jobs can reach the functions.

## Phone builds (EAS)

Expo's build service (EAS) builds the Android app in the cloud, from the settings in `apps/mobile/eas.json`. The Expo project is `@tech-10xspace/kraphtsmen`, linked in `apps/mobile/app.json`, so sign in with an Expo account that belongs to `tech-10xspace`. Run its commands from `apps/mobile` with `npx eas-cli@latest`, after signing in once with `npx eas-cli@latest login`. The project needs EAS CLI 27.10.0 or newer. The CLI isn't one of the project's dependencies, because Expo's doctor fails when it's installed in the project.

| Profile | Makes | Its settings come from |
|---|---|---|
| `development` | an APK with Expo's development client, which loads the app from `npx expo start` on this PC | `apps/mobile/.env.local`, as for the web build |
| `preview` | a standalone APK that testers install from a link; it follows `main` by itself (below) | the `preview` environment on expo.dev |
| `production` | the `.aab` for Google Play; EAS raises the version code on every build | the `production` environment on expo.dev |

The app reads two public settings, `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. For `preview` and `production` builds, set them on the project's Environment variables page on expo.dev: the hosted dev Supabase project's for `preview`, the production project's for `production`. They're public by design, so plain-text visibility is fine. Never put the service-role key or a Paystack key there.

```bash
cd apps/mobile
npx eas-cli@latest build --platform android --profile preview
```

`npx eas-cli@latest submit --platform android` sends the latest production build to Google Play's internal testing track as a draft, which you then roll out from Play Console. Store submissions wait for the owner's yes.

### The preview builds follow main

Every merge to `main` that touches the app reaches the testers' preview builds by itself (the owner's answers of 2 Dec 2026). The workflow in `apps/mobile/.eas/workflows/preview.yml` runs on Expo's servers and checks whether the app's native parts changed:

- **They didn't:** it publishes the new code to the `preview` channel. A phone downloads it on one launch and runs it from the next, so a tester closes the app fully and reopens it, up to twice.
- **They did** (a new native library or permission, the icon or splash, an Expo SDK upgrade): an update can't carry that, so it makes a new preview build. Testers install it once from its link on expo.dev, and updates flow again after that.

A merge that lands while a build with the same native parts is still being made waits for that build, then updates it, instead of making a second one.

Nobody runs a command, and no EAS token sits in GitHub, because Expo runs the workflow through its GitHub app. Claude Code can't start it by hand: `.claude/settings.json` denies `eas workflow:run`, and because project settings load only in sessions started inside the repo, a session started elsewhere needs the same rule in its user settings. The pre-push hook refuses a commit whose workflow starts on anything but a push to `main`, because Expo runs a workflow from the pushed commit itself. Pilot and production updates stay manual (promote-prod). A slice's migrations reach the hosted dev project before its PR merges, so an update never calls what the dev database doesn't have yet. Each run is on expo.dev, under the project's Workflows.

Set up once, by the owner:

1. In `apps/mobile`, run `npx eas-cli@latest update:configure`. It writes the update URL and the runtime version into `app.json` and a channel per release profile into `eas.json`; the runtime version then follows the app's fingerprint (PLAN.md, DX-8).
2. On expo.dev, open the project's GitHub settings, install Expo's GitHub app, connect `10xosborn/workflow-pro` and set the base directory to `apps/mobile`.
3. Make the first preview build by hand, with the command above, so EAS can create the app's signing key: answer yes when it offers to generate a new Android keystore. EAS keeps the key, and every later build signs with it, so a new APK installs over the old one and keeps its data. The workflow's builds need that key to exist.

### Expo Observe

Release builds report how fast the app starts and each screen opens, plus their errors and crashes, to the project's Observe tab on expo.dev. Debug builds and the web build send nothing. `apps/mobile/src/lib/observe.ts` holds the settings:

- route parameters that carry personal data or name a record stay on the phone, and `src/lib/__tests__/observe-route-params.test.ts` fails on any new one that is neither filtered nor listed there as harmless;
- network traces stay off.

Expo stores each report's IP address, and the country it gives, for 90 days in the US; the privacy notice's draft says so.

Observe has no filter for error messages, so keep personal data out of every thrown error. Preview and production builds upload their source maps, so stack traces read as source. Observe stands in for the plan's Sentry until the error-reporting decision for the pilot (TODOS.md).

## After cloning

Install the repo's git hooks and turn on long-path support (needed on Windows):

```bash
node scripts/install-hooks.mjs
git config core.longpaths true
```

The script copies the hooks in `.githooks/` into the clone's own `.git/hooks`, so they also guard a branch from before they existed. Run it again whenever `.githooks/` changes.

- The `commit-msg` hook keeps commit credit with the owner. It removes `Co-Authored-By` lines that name Claude or Anthropic, `Claude-Session` trailers, "Generated with Claude Code" lines and claude.ai session links.
- The `pre-push` hook refuses a push that would update `main`, force-update or delete a branch, or move or delete a tag. `main` changes only through pull requests. It also refuses a commit whose Expo workflow (a file in an `.eas/workflows` folder) starts on anything but a push to `main`, because Expo runs a workflow from the pushed commit itself. Commits made through GitHub's API or web editor skip it.

### Outside git

Claude Code's memory and settings, gstack's settings and records, and the QA and eval reports in the clone's `.gstack` folder stay on the PC and aren't backed up. This repository is public: never commit them, or anything else that describes the PC, to any branch.
