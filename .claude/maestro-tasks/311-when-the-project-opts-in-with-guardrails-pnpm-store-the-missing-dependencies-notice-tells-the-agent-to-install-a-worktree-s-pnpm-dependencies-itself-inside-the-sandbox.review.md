# 311 — manager review (direction brief, round 1)

## Goal

When `GUARDRAILS_PNPM_STORE` is set, the missing-dependencies notice tells the agent to run one exact sandboxed `pnpm install` in a linked pnpm worktree. Every other case keeps today's text. The orchestrator template and the manager skill's step 4.0 follow the notice. Plugin patch bump and lib rebuild included.

## Deviations

- **An added condition:** the new branch also requires the folder to be a linked worktree (its `.git` is a file). This matches the guard, which allows the command only there; elsewhere the notice keeps today's text. It is a narrowing, not a widening.
- **Partial-install investigation took the fallback, with no marker change.** Real failed installs ran in a throwaway fixture of linked worktrees under `/tmp/claude-1000`, with a throwaway HOME and store, on pnpm 12.10.1 on Linux. A fetch failure or a mid-fetch kill leaves only `.pnpm`, which today's check already reads as missing. A failed root postinstall still writes `.modules.yaml` and the top-level links, so no file pnpm writes tells a failed run from a good one. The notice and both skills say "a non-zero exit means not installed".

## Decisions

- `missingDependenciesNotice(dir, reader)`: the `worker-worktree` reader adds the manager's write-scope precondition. It runs the command only if its own sandbox can write the sibling `<repo>-task-NNN`; otherwise it relays `!`.
- The `MAESTRO_WORKER_INSTALL_FOLLOWS` early return is kept. No script runs an install, and nothing is added to `excludedCommands` or `permissions.allow`.
- The template paragraph now reads "never install in any way the notice does not name". The ban on symlinking `node_modules` is kept.

## Touches

- `apps/maestro/src/core/worktree-deps.ts` and its test
- `plugins/maestro/scripts/maestro-task-status.cjs` (the `135` comments, the reader at the `worker-worktree` call)
- the generated `plugins/maestro/scripts/lib/maestro-session.cjs`
- `plugins/maestro/templates/maestro/SKILL.md`
- `plugins/maestro/skills/maestro-manager/SKILL.md` step 4.0
- `plugins/maestro/.claude-plugin/plugin.json` (0.16.71 to 0.16.72)
- Still to come: @scribe on `task-queue/task-claims.md` and `maestro-architecture/session-state.md`. The `.claude/scripts` mirrors and the rendered orchestrator wait for the user's `! pnpm refresh:runtime`.

## Sibling impact

- **310:** it edits the same step 4.0 paragraph, the `worker-worktree` path, the libs and `plugin.json`. The planned order is this task first, then 310 rebases.
- **309 (install-update-hygiene)** edits `maestro-task-status.cjs`: whoever merges second rebases.
- **304** edits the manager skill: whoever merges second rebases.

## Questions

None.

## Proposed commit (landing, commit stop)

On `task-311`, base `ddfcfd28`, staging these 15 files by path: the 14 modified files in `git status` and the new `apps/maestro/test/core/worker-worktree-311.test.ts`.

```
feat(maestro): sandboxed pnpm install in the missing-deps notice under GUARDRAILS_PNPM_STORE (311)

When GUARDRAILS_PNPM_STORE is set, a linked worktree's only lockfile is
pnpm's and the worker runtime is not docker, the missing-dependencies
notice tells the agent to run one exact sandboxed pnpm install itself
(10-minute timeout, re-run on exit 0, no retry and a `!` fallback to the
user on failure). Every other case keeps today's text. The worker-worktree
notice adds the manager's write-scope precondition. The INSTALL_FOLLOWS
early return is kept; no script installs.

Partial-install investigation: a real fixture run took the fallback (no
completion marker): a failed postinstall still writes .modules.yaml.

Updates the orchestrator template, the manager skill step 4.0, the
task-claims and session-state docs, the libs and mirrors; bumps the
plugin to 0.16.72. Tests: worktree-deps, worker-worktree-311, and the
pinnedEnv scrub of GUARDRAILS_PNPM_STORE.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

Committed as 9677b3a5, rebased onto main 51694589 as 18bbcc92 (clean).

## Merge plan (merge stop)

Merge `task-311` at 54492925 into `main` (`--no-ff`, 0 behind, merges clean), via `maestro-task-status.cjs merge`, which also removes the worktree, deletes the branch and records the landing. Full verification: `pnpm verify` recorded GREEN on 54492925 (base 51694589), so the merge skips its own run if the merged code is identical. The plan's only step is the merge itself, which is SANDBOX-BLOCKED: the user runs it with `!`. Bookkeeping paths (epic inboxes, state.json, post-mortem.json, status.json, review files) are committed by the merge itself. No local changes are set aside or stashed.

## Proposed commit 2 (version bump after the rebase)

main already carries plugin 0.16.72 (task 309), so the project's version rule makes this task 0.16.73. On `task-311` at 18bbcc92, staging `plugins/maestro/.claude-plugin/plugin.json` and `.claude/maestro.json` (runtimeVersion, written by the user's `pnpm refresh:runtime`):

```
chore(maestro): bump plugin to 0.16.73 after rebase onto 309 (311)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

Run on the rebased tree with the bump: parity, worktree-deps and worker-worktree-311 (86 tests) pass. Full verification left to the landing (the `tested` run next).

Verified on the uncommitted tree before the first commit: affected tests (4 files, 88 tests, parity included), type check, lint, prettier all pass. Full verification left to the landing (the `tested` run after the rebase).
