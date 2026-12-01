# Report r033: 200-docker-workers-notice-a-stale-task-body-a-git-rewritten-epic-state-and-an-in-container-merge-of-main.md

- Task: 200-docker-workers-notice-a-stale-task-body-a-git-rewritten-epic-state-and-an-in-container-merge-of-main.md
- Written: 2026-12-01T19:05:33.704Z
- From session: containerized-workers-200

# Task 200 done report

**Outcome:** done. Commit `994ca38` on `task-200`, rebased onto main `1b4ff58`. Plugin bumped to 0.15.37.

**Verified:** `just verify` (lint, check, typecheck, test) green on `994ca38`: 245 files, 4831 passed, 14 expected fail, 5 skipped. Earlier on the pre-rebase tree the tester verified 244 files, 4826 passed, including a negative control for the write-tasks fix.

## What changed
- Task bodies: the host stamps every task body (`NNN-*.md` with an Acceptance criteria section) on tracker write, `sync`, container launch and after merge, switch-back, rebase, mark-merged and land-result. A container refuses a body that matches no stamp (`out of date in this container`). `## Blocked by` stays as a fallback for hosts that never stamped.
- Hand edits: covered by the host `sync` (the manager skill now says to run it after hand-editing a task file). Until then an in-place edit is refused in a container. An edit made by rename is invisible to a stale container until the host stamps.
- Epic `state.json`: re-stamped by the `maestro-task-status.cjs` exit hook (`stampSharedFiles`) after merge, switch-back, rebase, mark-merged and land-result. A raw `git merge` typed outside a Maestro command does not re-stamp (same as `status.json` today).
- Container writes (manager direction on m022): the new `maestro-task-status.cjs post-mortem <task> --file <bullets.md>` command and `maestro-write-tasks.cjs` re-stamp the file they write; the orchestrator template's Step 5 uses `post-mortem` instead of `Edit`. Any other edit in a container stays refused until the host syncs. A worker on an older template that still uses `Edit` for the Post-Mortem is refused on its next container command until the host runs `sync`.
- Defect found by @test and fixed: `maestro-write-tasks.cjs` wrote the new task file before the freshness check refused. The check now runs first; a refused batch writes nothing.
- Report commit range: `mergedDefaultTips` in `landing-guards.ts` reads the branch reflog for `merge <default branch>` entries and excludes the merged-in tip (true merge and fast-forward). A merge of a side branch is not excluded.
- Fail-open fix: `maestro-approval-guard.js` returns "ask" for `git commit`/`git merge` (Bash, Monitor, REPL) when `lib/maestro-epic.cjs` cannot load.
- Tests: `testTimeout` 60 s for the unit project; the four 30000 ms per-test overrides in `landing-192-r7` and `landing-192-review3` are removed and those tests pass under full-suite load. New tests: `stale-body-and-epic-state-200`, `landing-guards-200`, `approval-guard-fail-closed-200`.
- Docs: task-queue (4.15) and maestro-architecture (1.55) concept skills, graphs regenerated.

## Worktree and git (the live run of the 204 flow)
- `worktree` adopted the existing `maestro-task-200` worktree and created no second one.
- `git add` and `git commit` worked from the worktree with no help from the user.
- `git rebase` did NOT work from the sandbox: it was refused with `unable to unlink old '.claude/scripts/lib/maestro-epic.cjs': Operation not permitted`. Blocked path: `.claude/scripts/lib/maestro-epic.cjs` (the sandbox forbids writes under `.claude/scripts`). Worse, the refused rebase left the worktree half-switched to main's files (a dirty tree and 8 untracked files) while printing "Nothing was rebased". The user restored the tree (`git restore --source=HEAD --staged --worktree .`, then `git clean -fd`) and ran the rebase on the host. Suggest: `rebase` should check the tree is writable before it starts, and a refused rebase should leave the tree as it found it.

## Conflicts resolved in the rebase (user-approved)
- `.claude/skills/task-queue/SKILL.md`: metadata only (set v4.15 on top of main's 4.14).
- `scribe-output/task-queue.ast.json` and `scribe-output/maestro-architecture.ast.json`: took main's copy, regenerated with extract + apply; one graph rename (effect-138 to effect-139, 0.96) approved by the user.

## Findings and suggested ticket changes
- `maestro-write-tasks.cjs` has no `.claude/scripts` mirror, so parity does not cover it. Consider mirroring it or adding a parity entry.
- Test gaps (non-blocking): no test that a refused write-tasks batch leaves other task files untouched; a fresh container with zero stamps is covered only indirectly.
- The ticket listed `epics.ts` under touched surfaces, but it was not changed: the epic re-stamp lives in the `task-status.cjs` exit hook.
- The `vitest` testTimeout of 60 s is not described in any concept skill.

## Post-mortem notes
- One loop-back: @test found the write-before-check defect; fixed in one round. The manager review passed once (m022, on-track) with the container-write addition above.
- `apply` asks an interactive rename question; the task-queue graph needed a user decision after the rebase.
