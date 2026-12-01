# Manager review brief: task 204

## Goal

A host epic worker starts its `claude` session inside its own task worktree (so the claude-tools commit grant in the worktree's `.claude/settings.local.json` applies), and the `CODE_GRAPH_AUTO_UPDATE=0` stopgap from 201 is gone from both launch sites.

## Deviations

- Backend also wrote the tests (the ticket requires them).
- `gate-project.ts` is unchanged. A widening of `maestroProjectDirs` for a worktree with no `maestro.json` was tried, broke the existing run-metrics test and conflicted with the pointer design, so it was reverted. That case is covered by copying `maestro.json` into the worktree and re-copying it on adoption.
- The `maestro-manager` skill says "version 0.3.58 or later of the graph tool" and does not name code-graph, because two existing tests ban skill names in that file. The explicit "code-graph 0.3.58 or later" is in `task-queue/sub-concepts/epics.md`.
- Epic records and channel payloads from a worktree session are not covered by a new test (claims, status.json and adoption are). Acceptance criterion 5 names epic reports and channels too: the test step should close that gap.

## Decisions

- **Grant names: written, and also printed.** The new `worker-worktree <file>` command merges them into the new worktree's own gitignored `.claude/settings.local.json` under `sandbox.filesystem` (idempotent, other keys kept). Reason: a session loads settings only from the folder it starts in and the names are exact per worktree, so a manual copy is an extra step. Printing lets `/setup-claude-guardrails` take them too. It never touches the main checkout's settings.
  - allowWrite: the worktree git dir, `<common>/objects`, `refs/heads/task-NNN` (+ `.lock`), `logs/refs/heads/task-NNN`, `packed-refs` (+ `.lock`).
  - denyWrite: `config.worktree`, `gitdir`, `commondir`.
- **Manager flow:** `worker-worktree` refuses (nothing created) if the task file is not committed on main; otherwise creates worktree and branch, or confirms an existing one, and prints the `!` hand-off when the sandbox blocks `git worktree add`. `ready` now gives each host task `launchFrom` and `prepare`; Docker tasks launch from the main root as before.
- **Adoption:** a session started in a task worktree leaves a `worktree.json` pointer in main's session dir; its `worktree` call adopts that worktree and creates no second one.
- `.claude/logs/` added to `GITIGNORE_ENTRIES` in `install.ts` (now exported) and `maestro-install.js`; `manifest.md` updated.
- Plugin bumped 0.15.34 to 0.15.35 (patch).

## Touches

- `apps/maestro/src/core/`: `epics.ts`, `worker-runtime.ts`, `install.ts`
- `plugins/maestro/scripts/`: `maestro-task-status.cjs`, `maestro-install.js`; generated `scripts/lib/*.cjs` rebuilt; `plugin.json`
- `plugins/maestro/skills/maestro-manager/SKILL.md`
- `.claude/skills/`: `task-queue/sub-concepts/epics.md`, `maestro-architecture/SKILL.md`, `installing-maestro/sub-concepts/manifest.md`
- Tests: `worker-worktree-204.test.ts` (new), `worker-auto-update-env-201.test.ts` (rewritten), `epics-cli`, `worker-model`, `worker-runtime`

## Sibling impact

- Shares `epics.ts`, `worker-runtime.ts`, the `maestro-manager` SKILL.md, libs and `plugin.json` with 200 and 206: merge order is 202 (landed), then this; 200 rebases onto it.
- Task 206 rewrites `worker-code-mode-cli-187.test.ts`; this task leaves that file untouched. Eight tests in it fail in the sandbox (`claude --version` did not answer), identically on main.
- The `.claude/scripts/` mirrors are stale until the user runs `pnpm refresh:runtime` (3 parity tests fail until then).

## Questions

- Is writing the grant into the worktree's `settings.local.json` acceptable, or should the command only print the names? (The write stays inside the gitignored file of the new worktree and never touches main.)
