# Report r005: 196-a-task-resumed-from-another-machine-starts-from-its-pushed-branch-and-a-late-manager-verdict-visibly-replaces-the-fallback-human-review.md

- Task: 196-a-task-resumed-from-another-machine-starts-from-its-pushed-branch-and-a-late-manager-verdict-visibly-replaces-the-fallback-human-review.md
- Written: 2026-11-30T02:45:30.544Z
- From session: multi-epic-coordination-196

# Report: task 196 done

**Outcome:** implemented, committed on task-196 as 8714c12 (not merged yet; the merge needs the user's approval).

**Verified:** commit 8714c12 with the full suite green (`just verify`: lint, check, typecheck, 220 test files, 4323 tests passed, 5 skipped) and the parity test passing (44 tests). Plugin version 0.15.26 to 0.15.27 (single patch bump).

## What changed

1. `worktree` starts from `origin/task-NNN` when no local `task-NNN` exists. It prints the base it used and the exact fetch command, and never fetches itself. With no remote-tracking ref it keeps the default base and prints the fetch command. An existing local branch is unchanged. A sandbox-blocked `git worktree add` prints the exact `!` command and is not retried.
2. A manager verdict recorded after the fallback human review replaces the pending review. Said in the gate denial, both `reviewDeliveryWords` fallback lines, the orchestrator template and the manager skill. The template tells the worker to note in the brief which one decided the stop (verdict id or the user's answer).
3. A side file next to a task never becomes a task: among files sharing a task number only the one with `## Acceptance criteria` is a task (`withoutSideFiles`, identical in tasks.ts and maestro-tasks.cjs). The template points workers to `.claude/maestro-tasks/notes/` for side files.

## Choices (both confirmed by the manager on m006)

- A missing remote-tracking ref falls back to the default base with the fetch command printed; it does not refuse.
- A side file whose task number no task uses still counts as a task.

## Findings (accepted by the reviewer, not fixed)

- An `origin/task-NNN` already merged into the default branch would start the worktree from old work; the output names the fetch and `merge --ff-only` follow-up. A cheap ancestor guard is possible later.
- A side file that itself carries `## Acceptance criteria` would still count as a task.
- The no-epic fallback line in maestro-epic.cjs lacks the late-verdict note (no manager can exist there).
- The brief line recording the deciding verdict is worker prose, enforced by no code.
- The printed fetch line is `! git -C '<root>' fetch origin task-NNN` (works from any cwd).

## Post-mortem notes

- The worktree git metadata is not writable from the sandbox: staging, commit and rebase each needed a hand-run `!` command. No rebase was needed: main moved only by epic bookkeeping commits that touch none of this task's files.
- The reviewer wrote no scribe payload in a worktree run; the orchestrator wrote it.

## Suggested ticket changes

- Task 197 shares plugin.json, generated libs and mirrors: whichever lands second rebases, runs `pnpm refresh:runtime` and takes 0.15.28.
