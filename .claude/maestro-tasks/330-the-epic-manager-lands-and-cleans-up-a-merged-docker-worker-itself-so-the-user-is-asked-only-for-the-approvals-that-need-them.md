# The epic manager lands and cleans up a merged Docker worker itself, so the user is asked only for the approvals that need them

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today, after the user approves a Docker worker's merge in the manager session, the user still has to run three host steps by hand with a `!` command: the merge itself, closing the worker's herdr tab, and removing the worker's task worktree and branch. The user's goal: the manager-worker loop runs on its own, and the user is asked only for the escalations that exist by design (a merge or commit that changes host-run files such as skills, scripts, settings or plugin source, and the rest of the manager's user-only list). This task removes those three hand-offs. It needs code changes (the task-status and epic command sources, the generated plugin libs, the protected-copy exclusion list the installer writes), tests, the manager skill's text, a plugin version bump and a lib rebuild.

1. The host merge (post-mortem p063). The manager ran the sandboxed `merge` form, which cannot read the approvals folder, so a merge whose branch changes host-run files refused even after the user's answer was recorded and `approval-check` printed APPROVED. A sandbox-exempt `docker-merge` form already exists (task 289: the exempt form of `merge` for a Docker worker's task only; it refuses a host task and never runs the worktree teardown, verify or regenerate commands), and the project's settings already list it. Assumed, unverified: neither `merge-plan` nor the maestro-manager skill points the manager at `docker-merge` for a Docker worker's task, so the manager ends up with a `!` line. Confirm the real cause first and fix that, so that after the user's recorded merge answer, the manager runs the merge itself in one call, and it reads the approval record. Whatever is unrelated to this task's approvals must not change: a host worker's merge stays a `!` line for the user, and without the user's recorded answer for a host-run-change branch the merge still refuses.

2. Closing the worker's pane (post-mortem p060). `close-worker` accepts only pane ids of the form `w<digits>:p<digits>`, but this herdr's real ids contain letters (`wR:p3F`, `wR:p3M`), and `answer`, `review-verdict` and `send` deliver to those same ids. So `close-worker` can never close a Docker worker here. Accept herdr's real pane id form, and still refuse any word herdr could resolve to another pane (`focused`, `all`, a bare number), as task 280 intended.

3. Removing the worker's worktree and branch. `finish-worker` cannot remove the task worktree from the manager's sandbox, because the sandbox keeps `.git/worktrees` read-only. It prints a `git worktree remove` and a `git branch -d` for the user. Give `finish-worker` the same kind of pinned, sandbox-exempt form `docker-merge` has, run from the installed plugin's protected copy, so the manager removes the merged worker's worktree and branch itself. It removes only a worktree recorded for that epic's worker whose task is recorded as merged, deletes the branch only with `-d` (never force), and never runs the project's worktree teardown or any other file a sandboxed session could write (the rule task 289 set for every exempt command).

Out of scope, by an earlier decision: `refresh:runtime` for a Docker worker's worktree stays the user's step. Task 258 decided a worker must not run it, because it runs the branch's own package script and could rewrite the hooks that guard the worker. Do not change that.

Update the maestro-manager skill so that its merge and clean-up sections name these commands as the manager's own steps, and update the workers-and-landing developer skill to match.

## Acceptance criteria

- [ ] The real cause of p063 is named in the done report. After the user's recorded merge answer on a Docker worker's task, the manager's merge (as `merge-plan` or the skill names it) runs in the manager's own sandboxed session, in one call, with no `!` line; a host-run-change branch with no recorded user answer is still refused (tests)
- [ ] A host worker's merge is unchanged: still a `!` line through the protected copy (tests)
- [ ] `close-worker` closes a Docker worker whose recorded pane is herdr's letter form (for example `wR:p3M`), and still refuses `focused`, `all`, a bare number and an empty or malformed id (tests)
- [ ] `finish-worker` has a pinned sandbox-exempt form, written by the installer like the existing exempt forms, that removes a merged Docker worker's task worktree and deletes its branch with `-d` from the manager's sandboxed session; it refuses a worker that is not recorded, a task that is not recorded as merged, and a host worker, and it never runs the worktree teardown (tests)
- [ ] The maestro-manager skill's merge and clean-up sections name these as the manager's own steps, and say what still goes to the user: host-run-change and user-only approvals, a host worker's merge and `refresh:runtime`
- [ ] The workers-and-landing skill describes the new exempt form and the widened pane id
- [ ] Plugin version bumped (patch), libs rebuilt, the user runs `pnpm --dir <worktree> refresh:runtime`, the parity test passes, and the full verification at landing is green
- [ ] Host check, in the done report: the next merged Docker worker in this epic is merged, closed and cleaned up by the manager with no `!` command for the user, except an approval question

## Touched surfaces

- apps/maestro/src/core/protected-plugin.ts (EXCLUDED_IDS, the exempt-form table and its install text)
- apps/maestro/src/core/worker-delivery.ts (herdr pane id check)
- apps/maestro/src/core/landing-plan.ts and the task-status entry (merge-plan's Docker merge step), only if the cause is there
- apps/maestro/src/core/plugin-entries/maestro-epic.ts and maestro-task-status sources (finish-worker exempt form)
- plugins/maestro/scripts/lib/*.cjs (generated) and the .claude/scripts mirrors
- plugins/maestro/skills/maestro-manager/SKILL.md
- .claude/skills/workers-and-landing
- .claude/settings.local.json sandbox exclusions (written by the installer, not by hand)
- tests under apps/maestro/test
- plugins/maestro/.claude-plugin/plugin.json (version, shared)

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q065 (2026-12-17T18:21:54.376Z)

Question:

> # Task 330: host step needed before the commit request
>
> All of task 330's changes are done and reviewed: code, tests, plugin libs rebuilt, plugin 0.16.106, maestro-manager and workers-and-landing skills. The parity test fails only because this worktree's `.claude/scripts` mirrors are stale. A container cannot refresh them (task 258 keeps it the user's step).
>
> Please have the user run this on the HOST, exactly:
>
>     ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-330 refresh:runtime
>
> Then tell me it ran. I will re-run the parity test and the affected tests, then send the commit request with the result.
>
> If not answered, I'd otherwise assume: nothing; I wait.

Answer:

> The user ran pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-330 refresh:runtime on the host. Re-run the parity test and the affected tests, then send the commit request with the result.
