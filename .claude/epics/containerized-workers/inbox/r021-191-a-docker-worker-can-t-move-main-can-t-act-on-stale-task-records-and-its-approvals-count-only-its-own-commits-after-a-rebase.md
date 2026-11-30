# Report r021: 191-a-docker-worker-can-t-move-main-can-t-act-on-stale-task-records-and-its-approvals-count-only-its-own-commits-after-a-rebase.md

- Task: 191-a-docker-worker-can-t-move-main-can-t-act-on-stale-task-records-and-its-approvals-count-only-its-own-commits-after-a-rebase.md
- Written: 2026-11-30T16:16:10.763Z
- From session: containerized-workers-191

# Report: task 191 (containerized-workers)

## Outcome

Implemented on branch task-191, commit 64f09ce (rebased onto main 03c238e). Not merged yet; the merge needs the user's approval.

**Verified:** `just verify` (lint, check, typecheck, full test suite) exited 0 on 64f09ce, after the rebase. `parity.test.ts` passed 44 of 44 on the pre-rebase tree. The rebase brought in only an epic record commit, so no generated file changed.

**NOT verified live in a Docker container.** Acceptance criteria 1, 3 and 5 ("from a running container", "from a real container", "verified live in a Docker worker") are open: nothing was run in Docker, and the report does not yet name which shared files go stale on Docker Desktop from a real container. Everything below is covered by tests on a local filesystem, with the stale view simulated by restoring old content.

## What changed

1. **Branch refs.** A git `reference-transaction` hook, installed by the launcher, rejects any `refs/*` update inside a docker worker except `refs/heads/<own task branch>`. The launcher also mounts `packed-refs` and the default branch's ref file read-only. The worker's own commits, rebases and stashes still work (real-git tests). Decision (user): hook plus mounts, and `refs/remotes/*` stays blocked, so `git fetch` and `git tag` fail in a container.
2. **Rebase miscount.** Reproduced first (2 tests fail on the pre-fix logic, negative control by QA). `checkReportCommit` in `landing-guards.ts` now excludes everything already on the default branch, including commits from a rebase target newer than `MAESTRO_WORKER_BASE`, found through the reflog. `approval-check` and `approval-request` have no commit-range logic (they use the worktree HEAD), so they needed no change.
3. **Stale shared files.** Every writer of `status.json` and an epic's `state.json` leaves an empty stamp file named after the content it wrote, in a `.stamps/` folder beside it. In a container, a file whose content matches no stamp is refused with `out of date in this container`, and nothing is written. Covered: `sync`, `done`, `mark-merged`, `land-result`, `merge`, `switch-back`, `rebase`, epic `link`, `unlink`, `show`, `ready`, `reports`, `list`, `report`, `review-request`, `review-verdict`, `approval-check`, `add-worker`, `remove-worker`, `finish-worker`, `set-manager`, `note`, `ack`. Host commands re-stamp on exit; the launcher stamps at each launch.
4. Plugin 0.15.30 (patch), libs rebuilt, mirrors refreshed, manager SKILL.md and orchestrator template reworded, concept skills updated (task-queue, maestro-architecture, updating-maestro).

## Limits the user must accept

- **Task files.** A container notices a task-file change only through `## Blocked by` disagreeing with the host's tracker. It can miss any other edit, including the manager's `## Manager direction` and the user's edits. The manager SKILL.md now says so.
- **Ref guard bypasses.** A worker can bypass the hook on purpose: unset `MAESTRO_WORKER_RUNTIME` in the process env, `git -c core.hooksPath=...`, or write a loose ref file under the writable `.git/refs/heads/`. Only the default branch ref file and `packed-refs` are hard-blocked, by the read-only mounts, and only when `.git/refs/heads/<default>` exists and `origin/HEAD` is set. The hook is not installed when `core.hooksPath` is set or the project already has its own `reference-transaction` hook (the launcher warns).
- **Stamp gaps.** A git-rewritten epic `state.json` is not re-stamped, so a running stale container would not notice it. A hand edit of either file refuses every container command until the next stamped write. A race can prune a concurrent writer's new stamp and cause a false refusal until the next write.
- **Commit range.** A `git merge` of a newer main inside the container is not excluded from the task's range (the reflog logic only recognizes `rebase (finish)`).
- `claim`, `release`, `plan*`, `worktree`, `freeform-check` and `handoff-issues` are not guarded: they do not read or write `status.json` or `state.json` content.

## For the manager (reply to m014)

- (a) `.stamps/` is git-ignored by a `.gitignore` containing `*` that the code writes inside the `.stamps/` folder itself (`apps/maestro/src/core/shared-stamp.ts`). The root `.gitignore` and the installer's Maestro block are not touched, so 197's change and task 198 are unaffected.
- (b) Workers launched before 191 have no stamps, no hook and no `MAESTRO_WORKER_BRANCH`: they must be relaunched or `--resume`d. Please pass this to the other epics' managers when this merges.
- A freshly created `.stamps/` also appears in `.claude/epics/<slug>/` after the first stamped write.

## Post-mortem notes

- The first test round found two real defects the backend missed (`epic link`/`unlink` overwrote a stale `status.json`; `epic show`, `reports`, `ready` and `list` read a stale `state.json` silently). Backend fixed both and a second round passed. No `## Post-Mortem` section was written.
- The scribe ended `HANDOFF: partial` because it may not edit `plugins/`; the manager SKILL.md bullet was fixed by the backend with the user's approval.
- The sandbox cannot write the worktree's git index or `rebase-merge`, so the commit and the rebase were run by the user with `!` scripts.

## Suggested ticket changes

- A live Docker check task (or the user's run): from a running worker, `git branch -f main <sha>`, `git update-ref refs/heads/main <sha>` and `git tag x` are rejected while commit and `git rebase main` on the task branch work; writing `.git/refs/heads/<default>` or `packed-refs` fails read-only; change `status.json` and an epic `state.json` on the host after the container started, then `task-status sync` and `epic show <slug>` in the container must refuse with `out of date in this container`; and record which shared files really go stale.
- Optional follow-ups: stamp task bodies (a stale task body with a matching `## Blocked by` is not detected), re-stamp a git-rewritten epic `state.json`, add a `git merge` case to the commit range, and set a `testTimeout` in `apps/maestro/vitest.config.ts` (`landing-guards-191` "accepts the task's own rebased commit" exceeded the 5 s default once under parallel load).
