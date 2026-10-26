# Decisions

The owner's answers to questions asked while building WorkFlow Pro, oldest first. LOCKED and DEFAULT choices live in [SUPER_PROMPT.md](../SUPER_PROMPT.md); this log records what was decided after it.

| Date | Question | Answer | Consequence |
|---|---|---|---|
| 2026-10-26 | Where should the repo live? The Step 0 message said "in this folder"; SUPER_PROMPT 1.4 says `C:\dev\workflow-pro`. | `C:\dev\workflow-pro` | Short path with no spaces, so local React Native and Gradle builds work on Windows. The original folder (`C:\Users\10xosborn\SWE\Workflow Pro - Mobile App`) stays untouched. Claude Code runs from the new path from now on. |
| 2026-10-26 | The gstack fork (`10xosborn/gstack`) was 264 commits behind upstream (v1.62.0.0, 12 Aug) with no commits of its own. Sync it, or install it as it was? | Sync the fork, then install | Fork `main` fast-forwarded to upstream v1.91.253.0 and installed from the fork with `./setup --no-prefix`. gstack's update check now compares against the fork (`GSTACK_REMOTE_REPO`, `GSTACK_REMOTE_RAW_BASE` and `GSTACK_COMPARE_API` in `~/.claude/settings.json`), so upgrades only ever come from the fork. To take upstream changes: sync the fork on GitHub, then run `git pull` and `./setup --no-prefix` in `~/.claude/skills/gstack`. |
| 2026-10-26 | Which missing tools should be installed now? | GitHub CLI and EAS CLI | EAS CLI 26.0.0 installed; `eas login` is still needed. The GitHub CLI installer stopped at the Windows admin prompt (MSI exit 1602): install it with `winget install --id GitHub.cli -e`, then run `gh auth login`. JDK 17 and Android Studio are left for later, because only local Android builds need them. |
| 2026-10-26 | Install the optional material-3 skill? | Yes, from the owner's fork | `skills/material-3` copied from `10xosborn/material-3-skill` into `~/.claude/skills/material-3`, because the fork's plugin manifest installs from upstream (`hamen/material-3-skill`). Used only for Android interaction conventions; the look comes from DESIGN.md. |

## Notes

- 2026-10-26: gstack telemetry stays **off**. It was set during an earlier gstack install (`~/.gstack/config.yaml`), so setup did not ask again.
- 2026-10-26: the GitHub repo was created with the GitHub connector (signed in as `10xosborn`) instead of `gh repo create`, because the GitHub CLI isn't installed yet. Same result: private repo `10xosborn/workflow-pro`.
