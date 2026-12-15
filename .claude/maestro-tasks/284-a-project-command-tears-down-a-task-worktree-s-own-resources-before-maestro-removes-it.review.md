# Task 284: merge request, then the earlier requests and the round 1 direction brief

## Merge request: `task-284` into `main`

Commit `029ea66b3abb9d8029f51a5a4bc467305b5a9cd3`, which contains main's `21eb6b6e`. Plugin version 0.16.85. Nothing is pushed.

- **Verified:** full verification green on it (`pnpm verify`, exit 0, recorded with `tested`).
- **Merge plan:** READY, 0 commits behind main, no conflicts, no local changes to set aside. One step, the `merge` command. It also commits the epic and task bookkeeping files waiting in the main checkout. The sandbox blocks the step, so the user runs it as one `!` command.
- **Changed since the first commit, beyond the eight planned files:** 213 moved and renamed the quoting helper that 284 used, so `worktree-teardown.ts` now imports `shellQuoteIfNeeded` from `runtime-helpers.ts`. The quoting rules are the same.
- **Left out:** the version stamps of the internal skills. They would also mark 213's changes as checked against those docs, which was not done.


## Merge turn: commit request for bringing in main

The first commit is made: `c2d74046` on `task-284`. This request covers the next one: merging main's commit `21eb6b6e` **into** `task-284`. It does not merge 284 into main; that has its own approval later, after the full suite.

A preview of the merge shows conflicts in eight files, all generated or version files. No hand-written code, test or doc conflicts.

| Files | How I resolve them |
| --- | --- |
| `plugins/maestro/.claude-plugin/plugin.json`, `.claude/maestro.json` (version) | 0.16.85, the next patch after main's 0.16.84 |
| `plugins/maestro/scripts/lib/maestro-session.cjs` and its `.claude/scripts/lib` mirror | rebuilt from the merged source; you run one refresh command for the mirror |
| four `scribe-output/*.ast.json` files | regenerated from the merged skills |

Before that merge commit: type check, and the parity, landing and teardown tests. After it: the full suite, then the merge request.

Commit message: git's default merge message, with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.


## Commit request

Commits the finished work on `task-284` only. Nothing is merged or pushed. The branch is at `f78cf3e4`; the work is not committed yet.

### Changed

28 files: the two new core files (`worktree-teardown.ts`, `teardown-run-files.ts`), the setting in `landing.ts` and `types.ts`, `maestro-task-status.cjs`, `maestro-epic.cjs`, the generated lib and the `.claude/scripts` mirrors, the published land-the-task and maestro-manager skills, six internal skills with their `scribe-output` files, the version files, and the tests.

### Since the manager's on-track verdict

- The review found one blocker: the host-run check missed files the command names through `{path}`, `$PWD`, `$MAESTRO_WORKTREE_PATH` or an absolute path. It is fixed, and the second review passed.
- The docs now say plainly what that check does not see. The code was not changed for that.

### Verified

On the uncommitted work on top of `f78cf3e4`:

- After the last edit (wording only): type check, and 490 tests in 16 files (parity, teardown and the files that name land-the-task), all passing. Reported by the backend agent.
- Just before that edit: 322 parity, merge, landing and teardown tests, all passing.
- Full verification left to the landing.

Not tested: a `.git/config` that is a read-only bind mount, macOS, and a tracked change hidden from `git status` by git settings.

### Known limits of the host-run check (documented)

It does not see a file reached only through another file, a path the program builds itself, a program given only the folder, a bare variable or glob (`bash $SCRIPT`), or the default file of an unlisted tool (`Rakefile`, `mise.toml`). It can also ask when it did not need to.

### After this commit

`main` is already at plugin 0.16.84, so the merge turn needs a new version number, rebuilt libs and one more mirror refresh. The internal skills' version stamps are also done then.

### Proposed commit message

```
feat(landing): a project command tears down a task worktree's resources (284)

landing.worktree_teardown names a command Maestro runs on the host each time
it removes a task worktree (merge, mark-merged, finish-worker), after the
clean check and before the files are deleted. A failure never blocks the
landing. merge reads the command from the default branch as it was before the
merge; mark-merged and finish-worker read its committed config. In a container
nothing runs and the host commands are printed.

With a teardown set, a Docker branch that changes a file the command could run
needs the user's answer before its merge. A failed worktree removal now also
names the branch delete command. The plugin is bumped to 0.16.83, and the libs,
mirrors and docs are updated.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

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
