# A project with Docker workers lets sandboxed sessions write its own worker transcript folder, so finish-worker needs no ! command

> **Closed without work (ticket review, 2026-12-10): superseded by task 248** (manager-worker-messaging,
> done), whose install and update add the project's workers cache folder to the sandbox's allowed
> writes, so `finish-worker` and `prune` run from a sandboxed manager. The worktree-removal hand-off
> this ticket left to 212 was also covered by 248 (3). Nothing remains here.

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

With worker_runtime docker, every landing ends with an extra `!` command because the sandbox cannot write the host folder holding the worker's transcripts (~/.cache/maestro/workers/<project>/<worker>), so `maestro-epic.cjs finish-worker` fails with EPERM from a sandboxed manager. The install adds, only when the project's maestro.json sets worker_runtime docker, one absolute Edit allow rule scoped to THIS project's worker folder (~/.cache/maestro/workers/<project>/**, never all of ~/.cache) to the gitignored settings.local.json, the same way the channel Edit allow rule is written there (an Edit allow rule also widens the sandbox's writable paths). Both install implementations must agree: the app's installRuntime and the plugin's maestro-install.js; maestro-update and pnpm refresh:runtime reach it through the install. Switching worker_runtime away from docker, and uninstall, remove exactly that rule and nothing of the user's. .git/worktrees stays read-only: worktree removal remains a hand-off (task 212 folds it into its single ! line). Includes tests, the installing-maestro concept skill text, rebuilt plugin libs (the user runs `! pnpm refresh:runtime`), and a patch bump of the maestro plugin version.

## Acceptance criteria

- [ ] With worker_runtime docker, install writes one absolute Edit allow rule for this project's worker transcript folder into settings.local.json; without docker it writes none
- [ ] The app's installRuntime and the plugin's maestro-install.js produce the same rule; a test fails if they diverge
- [ ] Re-running install is idempotent; switching away from docker and uninstall remove only that rule
- [ ] A sandboxed session in a docker project can run `maestro-epic.cjs finish-worker` without EPERM (shown by a test on the written settings, plus a note of the manual check)
- [ ] The rule never covers more than ~/.cache/maestro/workers/<project>/**, and nothing under .git/worktrees is made writable
- [ ] installing-maestro skill updated; plugin libs rebuilt, parity test passes after the user's pnpm refresh:runtime, maestro plugin patch bump, just verify green

## Touched surfaces

- apps/maestro/src/core/install.ts (worker folder allow rule, add and remove)
- apps/maestro/src/core/worker-runtime.ts (WORKER_TRANSCRIPTS_REL, project folder name)
- plugins/maestro/scripts/maestro-install.js (same rule)
- plugins/maestro/scripts/lib/*.cjs (generated) and .claude/scripts mirrors
- .claude/skills/installing-maestro/ (rule documented)
- plugins/maestro/.claude-plugin/plugin.json (version, patch)
- apps/maestro/test/core (install tests)
- blocked by 212 (same plugin.json, libs and mirrors; 212 owns the ! line for worktree removal)

## Blocked by

- `212-landing-a-task-asks-for-one-merge-approval-and-at-most-one-command-with-the-merge-sequence-owned-by-the-land-the-task-skill.md`
