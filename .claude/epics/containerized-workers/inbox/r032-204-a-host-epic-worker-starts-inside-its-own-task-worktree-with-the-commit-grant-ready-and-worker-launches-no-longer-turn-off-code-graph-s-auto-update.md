# Report r032: 204-a-host-epic-worker-starts-inside-its-own-task-worktree-with-the-commit-grant-ready-and-worker-launches-no-longer-turn-off-code-graph-s-auto-update.md

- Task: 204-a-host-epic-worker-starts-inside-its-own-task-worktree-with-the-commit-grant-ready-and-worker-launches-no-longer-turn-off-code-graph-s-auto-update.md
- Written: 2026-12-01T17:38:04.086Z
- From session: containerized-workers-204

# Report: task 204 (done)

## Outcome

Task 204 is done on branch `task-204`, rebased onto main 7fa93f1 (task 198) and committed. Not merged yet.

- Commits: 78f03da (the work), 614e0ef (plugin bump to 0.15.36, because 198 took 0.15.35, plus the matching `runtimeVersion` in `.claude/maestro.json`).
- Verified on 614e0ef: `just verify` green (lint, check, typecheck, test: 241 files, 4788 passed, 14 expected fail, 5 skipped, 0 failed); parity test 44/44 after `pnpm refresh:runtime`.

## What changed

- `worker-worktree <task>` (new, in `maestro-task-status.cjs`): the manager creates the task worktree and branch first, then starts the worker's `claude` from it. It refuses when the task file is not committed on main, prints the `!` command when the sandbox blocks `git worktree add`, and removes the branch it created if that add fails.
- Grant: written into the new worktree's own gitignored `.claude/settings.local.json` (decision confirmed by the manager in m021). It first seeds absent keys from main's `settings.local.json` (read only), then merges allowWrite (worktree git dir, `<common>/objects`, `refs/heads/task-NNN` and its `.lock`, `logs/refs/heads/task-NNN`) and denyWrite (`config.worktree`, `gitdir`, `commondir`). No `packed-refs`.
- Adoption: a session started in the worktree is bound to it through a `worktree.json` pointer in main's session dir, so its orchestrator's `worktree` call adopts it and creates no second one. A worktree whose `maestro.json` is lost gets it back.
- `ready` gives host tasks `launchFrom` and `prepare`; Docker tasks launch from main as before.
- `CODE_GRAPH_AUTO_UPDATE=0` removed from the host `claude -n` command and the Docker `-e`; docs say workers need code-graph 0.3.58 or later.
- `.claude/logs/` added to `GITIGNORE_ENTRIES` in `install.ts` and `maestro-install.js`; a test checks both lists.
- `gate-project.ts` is unchanged: a worktree session still reaches main's claims, status.json, epic reports and channels, covered by tests run with `CLAUDE_PROJECT_DIR` at the worktree and at main.

## Findings

- Review rounds: three. Found and fixed (test step): a leftover `task-NNN` branch after a sandbox-blocked `worktree add`; `bindStartedInWorktree()` had no test that needed it; a prettier failure in `worker-runtime.test.ts`.
- Reviewer warning, documented in `task-queue/sub-concepts/epics.md`: the worker inherits main's local permission rules, and a re-run of `worker-worktree` re-adds any seeded entry the user removed from the worktree's file.
- Text only, no test: the manager SKILL.md launch order (prepare, then launch only after the `!` command ran) and the "code-graph 0.3.58 or later" doc lines.
- Not tested live: a real worker launched through the new flow. Nobody has started a `claude` session from a task worktree with the grant and committed in it.

## Post-mortem notes

- This session itself started in main, so the sandbox blocked `git add`, `commit` and `rebase` in its worktree (`index.lock` and `rebase-merge` under `.git/worktrees`); the user ran those by hand. This is exactly the case 204 removes for later workers.
- `@test` ended once with a bare `HANDOFF: FAIL`, which has no route in the Backend workflow; routed by the defect.
- The first commit message has a double space ("starts  in") from the hand-run command.

## Suggested ticket changes

None.
