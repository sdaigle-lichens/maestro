# Direction brief: task 284, round 1

## Goal

A project sets `landing.worktree_teardown`; Maestro runs it each time it removes a task worktree (`merge`, `mark-merged`, `finish-worker`), while the files still exist. A failing teardown never blocks the landing.

## Deviations

- Inside a container, the ticket asks only to print the host command. The implementation also keeps the worktree and branch, because the teardown needs the files, and prints the three host commands in order.
- Addition: with a teardown set, a Docker branch that changes a justfile, Makefile, `package.json`, compose file or a path the command names now needs the user's answer before its merge. 288's host-run check did not cover these files, and the teardown would run them on the host. It is broad: any `package.json` change asks.
- With no teardown set, output is unchanged except when a worktree removal fails: the note then also names the host `git branch -d` command, which part (a) of the ticket asks for.

## Decisions

- Order in `finish-worker`: service removal (287), clean check, teardown, worktree removal, branch deletion.
- 288's rule: `merge` reads the command from the default branch as it was before the merge. `mark-merged` and `finish-worker` read the committed config of the local default branch. If the project does not track `maestro.json`, the main checkout's file is used. If no source can be determined, nothing runs.
- The regenerate runner moved into core and is shared; there is no second runner.
- A retried removal can run the teardown again, so the command must be safe to repeat (documented).
- Part (b): with `.git/config.lock` held or the config at mode 0444, real git deletes the ref and exits 0, so no code change was needed. A config that is a read-only bind mount was not tested.

## Touches

- Core: `landing.ts`, new `worktree-teardown.ts`, `types.ts`, the maestro-session plugin entry and its generated lib
- Scripts: `maestro-task-status.cjs`, `maestro-epic.cjs`
- Published skills: land-the-task, maestro-manager
- Plugin version 0.16.82 to 0.16.83
- Tests: new `worktree-teardown-284.test.ts`, updated `landing-192.test.ts`

## Sibling impact

- Open plugin tasks share the plugin version, generated libs and mirrors: whoever merges later rebuilds and re-bumps.
- Docker siblings are affected by the wider host-run check only in a project that sets a teardown.

## Questions

- Is the wider host-run check right for this ticket, or should it be a separate one?
- Is keeping the worktree and branch inside a container acceptable?
