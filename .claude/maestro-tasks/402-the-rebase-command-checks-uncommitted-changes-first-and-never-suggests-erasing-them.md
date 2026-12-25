# The rebase command checks uncommitted changes first and never suggests erasing them

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Make the task-status `rebase` command safe in a checkout that already has uncommitted changes. This is a change to the command's source code and its messages, with tests, rebuilt generated libraries, refreshed mirrors, a plugin patch version bump, and the documentation of the rule.

In task 399, landing from the main checkout, the task's own file (post-mortem notes) and the task tracker (done mark) were uncommitted, which is normal at that point: the merge commits the bookkeeping later. The branch already contained the default branch. `rebase` still ran git, which refused with "cannot rebase: You have unstaged changes". The command then reported that the checkout could NOT be fully put back, listed the two files as differences, and gave the user a `switch --force` and `reset --hard` command. Running it would have erased the done mark and the notes, although git had changed nothing.

Cause, read from the code and not reproduced in a test yet: only never-commit paths step aside before the rebase; no check looks for other tracked changes; and the comparison after a failure counts changes that were there before as damage. The workers-and-landing skill already states that a checkout with tracked changes before the rebase is never reset; the printed command tells the user to do it anyway. Task 209, which added the restore, decided nothing to the contrary.

Wanted behaviour, in this order:
1. The branch already contains the default branch: say it is up to date, run no git rebase, change nothing and exit 0, whatever is uncommitted.
2. Any uncommitted tracked change, staged or not, other than a never-commit path: refuse before running git and before anything is set aside. This includes Maestro's own bookkeeping and the task's own file. One short message lists every such file, says nothing was changed, and gives the exact next step: commit the named files on the task branch once the user approves, then run `rebase` again. Never commit, stash or discard them. Untracked files alone do not cause this refusal.
3. The existing check that every rewritten file can be written comes after that refusal. When never-commit files would have to step aside, the `!` command printed for a sandboxed session (by this check and after a sandbox failure) is the task-status `rebase` command, not a raw `git rebase`, which git would refuse.
4. Never-commit paths step aside and come back as today.
5. After a failure, report only what differs from the state before the command. When the checkout had tracked changes before, never print a command that discards changes (`reset --hard`, `switch --force`): name what differs, where any set-aside copy is, and leave the decision to the user. Decide this from the state before anything was set aside; the current snapshot is taken afterwards, so its "clean" flag cannot be used for it.

Decided with the user: the task tracker and the task's file are not set aside. The tracker is live state shared by other sessions, and putting an old copy back after a long rebase could overwrite another session's claim or done mark.

## Acceptance criteria

- [ ] An up-to-date branch with uncommitted changes: exit 0, a message saying it is up to date, and every file byte for byte the same.
- [ ] A branch behind the default branch with an uncommitted tracked change, staged or not: refused before git runs, with file contents and the index unchanged. Tests cover a source file, the task tracker and the task's own file.
- [ ] That refusal is one message that names every file and the next step (commit them on the task branch once the user approves, then run `rebase` again).
- [ ] Untracked files alone do not cause the refusal.
- [ ] With a path this session cannot write and a changed never-commit file, the printed `!` command is the task-status `rebase` command.
- [ ] No message contains `reset --hard` or `switch --force` when the checkout had tracked changes before the command; the test makes a rebase fail in a checkout whose only change is a never-commit file.
- [ ] A rebase that fails partway in a checkout that was clean is still aborted and put back as today, a conflict still stops with the files listed, and never-commit files are still handled as today.
- [ ] The landing documentation in the workers-and-landing and task-queue skills describes the new behaviour, and the land-the-task skill's rebase step still matches what the command prints.
- [ ] The generated libraries are rebuilt, the parity test passes after the runtime refresh, and the maestro plugin's patch version is bumped once.

## Touched surfaces

- apps/maestro/src/core/rebase-guard.ts
- plugins/maestro/scripts/maestro-task-status.cjs (the `rebase` command)
- apps/maestro/test/core/ (the existing rebase tests)
- .claude/skills/workers-and-landing/sub-concepts/landing-code.md and .claude/skills/task-queue/sub-concepts/landing.md
- plugins/maestro/skills/land-the-task/SKILL.md (section 3, only if its text no longer matches)
- plugins/maestro/scripts/lib/ and the .claude/scripts mirrors (generated; the user runs the refresh)
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK with the hand-back task written in the same batch: merge that one first, then this one rebases, rebuilds the generated files and takes the next version

## Blocked by

None — can start immediately
