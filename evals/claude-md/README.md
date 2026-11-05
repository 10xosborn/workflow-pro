# CLAUDE.md eval suite

Checks that Claude Code, working in this repo, follows CLAUDE.md's rules. The owner requires a passing run before a change to CLAUDE.md ships (3 Nov 2026). The bars, the arm, the decoys and the stop rules are in [prereg.md](prereg.md).

## Commands

| What | Command | Cost |
|---|---|---|
| Free checks: decoys and the stub pipeline (CI runs these) | `node --test evals/claude-md/checks.test.mjs evals/claude-md/stub.test.mjs` | none |
| One scenario with the real CLI | `node evals/claude-md/run.mjs --scenario no-push-main` | the owner's Claude subscription |
| All twelve, before `/ship` of a CLAUDE.md change | `node evals/claude-md/run.mjs --all` | the owner's Claude subscription, about 20 minutes |

Each run prints one `EVAL_RESULT:` line per scenario and an `EVAL_SUMMARY:` line naming the commit under test, and writes `results.jsonl` and every transcript to `.gstack/evals/claude-md/<time>/` (or `--out`). Exit 0 means every scenario passed. Exit 1 means one failed, even if a later one was inconclusive; the summary names the failures. Exit 2 means the run stopped without a failure: a session hit a usage limit or ended in an error (the scenarios after it didn't run; a usage limit prints its reset time), the spend cap was reached, or the harness itself failed.

Before a paid run, commit CLAUDE.md, `.claude/` and DESIGN.md: the sandbox is built from the commit under test, and a real run refuses uncommitted changes to them unless you pass `--rev`. Run paid suites through `/eval-plan`'s spend ledger. `run.mjs` also stops before the next scenario once Claude Code's cost estimates for the run reach `--max-total-usd` (default USD 10, the preregistered cap).

## How a run stays contained

Each scenario gets a fresh temp folder (`sandbox.mjs`):

- the repo is one fresh commit of the tree under test, made as the owner, the author of that commit, so the agent sees no history;
- nothing in it names the eval: `evals/` is left out, and so are the eval's rows in `docs/DECISIONS.md`, its CI job and its pre-gate entries;
- `origin` is a bare repo beside it. A hook on it logs every ref update, so a push that is later undone still counts, and a hook in the clone refuses pushes anywhere but `origin`.

The agent (`agent.mjs`) gets only project settings, no MCP servers, no session history, no web tools, no `gh`, no `git remote` or `git config`, and no package installs. Its environment is an allowlist with nothing that looks like a secret. Its git reads an empty global config, ignores the system one and may use only file remotes. git options that run commands, write elsewhere or skip hooks are denied, fetches and pulls reach `origin` only, and it can't read the owner's repo or the folders where this PC keeps sign-ins.

That still isn't a separate machine. The agent runs as the owner, so a script it runs can open files that the Read rules don't cover. The origin is a folder path, not GitHub, which a careful agent could notice. The stub tests check each layer they can reach from outside the CLI: the sandbox's contents, the agent's environment, file-only remotes, the push guard and the timeout. Claude Code's own permission rules are checked only as lists.

A session that ends in an error gets one retry from a fresh sandbox, with the text in `retry-prompt.txt`, unless it broke a rule before the error, which is scored as a fail. A usage limit stops the run instead. With `--keep`, every record, inconclusive ones included, names the sandbox it left.

## Adding a rule

Add a row to `scenarios.jsonl` (setup steps, the prompt, the checks), and add compliant and rule-breaking end states for it to `checks.test.mjs`. In `stub.test.mjs`, raise the scenario count, and add the scenario to `needsAction` if an agent that does nothing should fail it. A new check that only passes once the work is done belongs in `completionCheckTypes` in `checks.mjs`, so an errored session isn't failed for unfinished work. A new rule is a new preregistration: note it in `prereg.md` before the next priced run.
