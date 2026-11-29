# WorkFlow Pro

A two-sided mobile app for Ghana's construction industry. Workers find verified jobs near them. Employers post jobs and hire verified workers. Both run the whole engagement in the app: offer, contract, site check-ins, approvals, Mobile Money payments through Paystack, and ratings.

One Expo codebase for Android and iOS, a Supabase backend and a small web admin panel.

**Status:** repo set up (Step 0). No app code yet. Phase 0 adds the Expo app, the admin panel, Supabase, CI and copy-paste setup steps for Windows.

- [SUPER_PROMPT.md](SUPER_PROMPT.md): product, design, stack, phases and open decisions
- [CLAUDE.md](CLAUDE.md): standing rules for Claude Code
- [docs/DECISIONS.md](docs/DECISIONS.md): the owner's answers, with dates
- [docs/mockups/](docs/mockups/): a teammate's HTML mockups. They show what the app does, never how it looks.

## After cloning

Install the repo's git hooks and turn on long-path support (needed on Windows):

```bash
node scripts/install-hooks.mjs
git config core.longpaths true
```

The script copies the hooks in `.githooks/` into the clone's own `.git/hooks`, so they also guard a branch from before they existed. Run it again whenever `.githooks/` changes.

- The `commit-msg` hook keeps commit credit with the owner. It removes `Co-Authored-By` lines that name Claude or Anthropic, `Claude-Session` trailers, "Generated with Claude Code" lines and claude.ai session links.
- The `pre-push` hook refuses a push that would update `main`, force-update or delete a branch, or move or delete a tag. `main` changes only through pull requests.
