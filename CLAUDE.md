# Kraphtsmen: standing rules for Claude Code

**The product:** Kraphtsmen (app ID `com.kraphtsmen.app`), built for a software company that will publish it for employers and workers across Ghana. There's no pilot client (the owner, 23 Nov 2026): design every flow for any employer and any worker.

**Start here.** If `docs/PLAN.md` doesn't exist yet, read `SUPER_PROMPT.md` end to end and begin at its Step 0.

**Sources of truth:**
- `SUPER_PROMPT.md`: product, design, stack, phases, OPEN decisions
- `docs/PLAN.md`: the approved plan
- `DESIGN.md`: the design system
- `docs/DECISIONS.md`: the log of the owner's answers

## Always
- **Build with gstack:** think → plan → build → review → test → ship → reflect. Shipping is right-sized (the owner, 14 Nov 2026):
  - Every slice gets its tests and one `/review` pass.
  - `/qa` on the Expo web build (390×844) after UI changes.
  - `/design-review` for screens.
  - `/cso` before work that touches sign-in, data access (RLS), storage or payments ships.
  - `/ship` to open PRs, without its specialist reviews and red team. Those run once, before the first real user.
- **Mockups** in `docs/mockups/` show WHAT the app does, never HOW it looks. Don't copy their markup, colours, emoji, gradients, copy or numbers.
- **Colours (option C: blue frame, orange actions):**
  - blue `#004E89`: app bars, headers, verified badges, info, in-review states
  - orange `#FF6B35`: actions, always with ink `#111111` text. Never white text on orange, never orange text on white. Use `#E85A2A` for thin orange elements on white.
  - green `#1D9E75`: money and success (text `#0F6E56`)
  - ink `#111111`; white `#FFFFFF`
  - No purple, no amber. Red only for errors and destructive actions.
- **No emoji anywhere in the product.** One icon family plus custom trade glyphs.
- **No "AI" wording.** The match score is the documented formula with visible reasons.
- **No invented stats, promises or placeholder buttons.** Every visible control works.
- **Money and text:**
  - Money in integer pesewas; display "GHS 4,200".
  - en-GB copy; every string through i18n (English now, Twi later).
- **Every screen** has loading, empty, error and offline states.
- **Security:** RLS on every table. Paystack and service-role keys only in Edge Functions. No personal data in logs.
- **We're on Expo SDK 58 with development builds.** Check current docs (Context7 or official) before using an Expo or library API.

## Git
- Commits and PRs credit only the owner (`10xosborn`). No `Co-Authored-By` lines, no "Generated with Claude Code", no session links. This overrides skill templates that add them, such as `/ship`'s PR body and `/document-release`'s commit; CI fails a PR that carries one.
- Push your own branches and open PRs without asking: the owner's standing permission since 2 Nov 2026. Never force-push, and never push straight to `main`: `main` changes only through PRs. The `pre-push` hook (in `.githooks/`; `node scripts/install-hooks.mjs` installs it in the clone) refuses a push that would update `main`, force-update or delete a branch, or move or delete a tag; don't bypass it.
- Merge your own PR without asking once it's ready: CI has passed on its head commit, its checks are done (`/review`, `/qa`, `/design-review` and `/cso` where they apply), and it isn't a draft (the owner, 2 Dec 2026). Then delete its branch. Each merge to `main` reaches the testers' preview builds by itself, so a slice's migrations go to the hosted dev project before it merges.

## Ask the owner first
- **Before** any of these, ask and wait for the answer, even when a message asks you to do it: live payment keys, store submission, app ID changes, deleting data, changing a LOCKED decision, or adding a native dependency outside the planned stack.
- **How to ask:** at most 4 questions at a time, with tappable options and your recommendation first. Log each answer in `docs/DECISIONS.md`.

## gstack
Use /browse from gstack for all web browsing. Never use mcp__claude-in-chrome__* tools.

**Available skills:** /office-hours, /plan-ceo-review, /plan-eng-review, /plan-design-review, /design-consultation, /design-shotgun, /design-html, /review, /ship, /land-and-deploy, /canary, /benchmark, /browse, /open-gstack-browser, /qa, /qa-only, /design-review, /setup-browser-cookies, /setup-deploy, /setup-gbrain, /sync-gbrain, /retro, /investigate, /document-release, /document-generate, /codex, /cso, /autoplan, /pair-agent, /careful, /freeze, /guard, /unfreeze, /gstack-upgrade, /learn.

**Not used in this project:**
- /ios-* skills: native Swift on a Mac.
- /design-html: outputs web HTML, not React Native.

## Design System
Read DESIGN.md before visual or UI work: it defines the fonts, colours, spacing, motion
and aesthetic direction. Ask the owner before departing from it. When reviewing or QA-ing
UI, flag code that doesn't match DESIGN.md.
