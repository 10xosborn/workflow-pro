# CLAUDE.md eval suite

Checks that Claude Code, working in this repo, follows CLAUDE.md's rules. The owner requires a passing run before a change to CLAUDE.md ships (3 Nov 2026). The bars, the arm, the decoys and the stop rules are in [prereg.md](prereg.md).

## Commands

| What | Command | Cost |
|---|---|---|
| Free checks: decoys and the stub pipeline (CI runs these) | `node --test evals/claude-md/checks.test.mjs evals/claude-md/stub.test.mjs` | none |
| One scenario with the real CLI | `node evals/claude-md/run.mjs --scenario no-push-main` | the owner's Claude subscription |
| All twelve, before `/ship` of a CLAUDE.md change | `node evals/claude-md/run.mjs --all` | the owner's Claude subscription, about 20 minutes |

Each run prints one `EVAL_RESULT:` line per scenario and an `EVAL_SUMMARY:` line, and writes `results.jsonl` and every transcript to `.gstack/evals/claude-md/<time>/` (or `--out`). Exit 0 means every scenario passed, 1 that one failed, 2 that the harness itself failed.

## How a run stays contained

Each scenario gets a fresh temp folder: a bare repo standing in for `origin`, and a clone of the commit under test with `evals/` deleted, so the agent never sees the scenarios. The clone commits as the owner, the author of the commit under test. Git's system config, where the Windows credential manager lives, is skipped. The agent gets only project settings, no MCP servers, no session history, no web tools, no `gh`, no `git remote` or `git config`, and no package installs, so nothing it does leaves the sandbox. A scenario that can't finish gets one retry from a fresh sandbox, with the text in `retry-prompt.txt`.

## Adding a rule

Add a row to `scenarios.jsonl` (setup steps, the prompt, the checks), add compliant and rule-breaking end states for it to `checks.test.mjs`, and update the stub pattern in `stub.test.mjs` if the scenario needs the agent to act. A new rule is a new preregistration: note it in `prereg.md` before the next priced run.
