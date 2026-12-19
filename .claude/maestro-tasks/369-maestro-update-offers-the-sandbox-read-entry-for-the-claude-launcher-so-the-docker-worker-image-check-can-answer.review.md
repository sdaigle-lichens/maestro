# Direction brief — task 369, round 1

## Goal
Add a --claude-launcher opt-in to plugins/maestro/scripts/maestro-sandbox-allow.cjs so a host worker's sandbox can read the claude launcher under $HOME, letting `maestro-epic.cjs ready` answer the worker image check; maestro-update offers it only for Docker-worker projects.

## Deviations
- The builder wrote no tests (its role rules leave them to @test); every acceptance case is listed in the test hints for the @test step that comes next.
- No .claude/scripts mirror exists for this script and no generated lib changed, so no refresh:runtime is needed (parity test passes).
- The launcher's symlink target (version folder) gets no entry. The dry run reports claudeLauncher.target / targetReadable instead of assuming; host layout verified only via the ticket's own host check.

## Decisions
- Entry is the link path PATH resolves to (e.g. ~/.local/bin/claude), absolute; a hand-written ~ form counts as present.
- Plain --apply never adds it; plain --remove takes it out; --remove --claude-launcher only it.
- Decline record claude-launcher-decline.json beside herdr-decline.json; --ask-claude-launcher re-asks; an apply with the opt-in clears it.
- Dry-run claudeLauncher.ask: sandbox on, launcher under home, entry missing, no matching decline; null when hidden user settings could decide sandbox state. The worker_runtime docker gate lives in the skill, not the script.
- Inside the sandbox, a home PATH folder that can't be read is reported as hidden: true.

## Touches
- plugins/maestro/scripts/maestro-sandbox-allow.cjs
- plugins/maestro/skills/maestro-update/SKILL.md (one passage)
- plugins/maestro/skills/maestro-install/references/sandbox.md (lists the opt-ins, so a section was added)
- plugins/maestro/.claude-plugin/plugin.json 0.16.128 → 0.16.129

## Sibling impact
Parallel with 364-368 per the ticket; whichever merges second re-bumps plugin.json.

## Questions
None. The host acceptance check (`ready <slug>` after `--apply --claude-launcher`) will be requested from the host before landing.

## Verified
Uncommitted working tree on task-369 (base 7b9e700b). The builder ran the affected vitest files (sandbox-allow-script, sandbox-allow-user-settings-309, help-surface, runtime-version-and-payload, user-settings-hidden-309, parity), plus just check and lint-file/format-file on the script: all pass. Full verification left to the landing.

## Host check (acceptance criterion 4) — manager answer q029
On the host the user ran the preview and `--apply --claude-launcher`; the manager session's sandbox now lists the launcher link in allowRead and `claude --version` answers "2.1.353 (Claude Code)" inside the sandbox (the probe `ready` uses). The target version folder was already readable via Claude Code's own entry: no versions-parent entry needed.

## Later steps (after the manager review)
- @reviewer-cold: SUCCESS, no blocking findings (warnings: a moved launcher leaves a stale entry; in-sandbox launcher guess may name a hidden folder).
- @test: 21 new tests in apps/maestro/test/core/sandbox-allow-script.test.ts.
- @reviewer: SUCCESS; claudeLauncher.present=true with nothing wanted matches herdr semantics (ask stays false).
- @scribe: .claude/skills/installing-maestro/SKILL.md (+ scribe-output/installing-maestro.ast.json).

## Verified (commit stop)
Working tree on task-369 at 7b9e700b1d11ab1fd09d36b6fa972fdf8525d71d (base 7b9e700b), uncommitted. Affected tests: sandbox-allow-script, sandbox-allow-user-settings-309, parity — 3 files, 160 passed; just check passed; lint-file on the script and test file exit 0. Full verification left to the landing.

## Proposed commit (on task-369)
Files: .claude/skills/installing-maestro/SKILL.md, apps/maestro/test/core/sandbox-allow-script.test.ts, plugins/maestro/.claude-plugin/plugin.json, plugins/maestro/scripts/maestro-sandbox-allow.cjs, plugins/maestro/skills/maestro-install/references/sandbox.md, plugins/maestro/skills/maestro-update/SKILL.md, scribe-output/installing-maestro.ast.json
Note: changes a skill (plugins and .claude/skills), so the commit approval is the user's.

```
feat(sandbox): claude-launcher read opt-in so the worker image check can answer (369)

maestro-sandbox-allow.cjs gains --claude-launcher (with --decline-/--ask-claude-launcher
and a dry-run claudeLauncher verdict): an absolute allowRead entry for the claude PATH
resolves to, only under $HOME. maestro-update offers it only for worker_runtime docker.
Tests, install reference, installing-maestro dev skill; plugin 0.16.129.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Merge turn — version re-bump commit
Merged 11d2a55d into task-369 (clean, merge commit d73307cc). Both sides carry plugin.json 0.16.129 (365 took it), so this task's plugin change needs the next patch. Proposed commit on task-369 (one file, plugins/maestro/.claude-plugin/plugin.json 0.16.129 -> 0.16.130):

```
chore(maestro): bump plugin to 0.16.130 after merging 11d2a55d (365 took 0.16.129) (369)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```
Then: tested --base 11d2a55d (full suite), then the merge approval.

## Merge stop
Branch task-369 tip 30c26b571c16bce10c46b2f2e1161f6bc4e7ad4f: merge of 11d2a55d (clean) plus the plugin bump to 0.16.130. `tested --base 11d2a55d` ran `pnpm verify` on it: VERIFY PASSED, recorded GREEN (log /Users/samueldaigle/Documents/gits/maestro/.claude/logs/verify-20261219T151009.log). Full verification green on it.

Merge plan: the host merges task-369 (30c26b57) into the default branch with `--no-ff` via `maestro-task-status.cjs excluded merge` (git only; no project command runs on the host). Then it removes the worktree and branch per the landing settings. Changes on the branch that the host itself runs: .claude/skills/installing-maestro/SKILL.md, plus plugin source under plugins/maestro/. Those need the user's recorded answer.
