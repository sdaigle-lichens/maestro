# The manager size-caps rule and both size tests read their base commits from one plain file

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Follow-up from 381. The rule .claude/rules/maestro-manager-size-caps.md gives a one-line headroom command that reads the base commit from a size test's source with a regular expression, so a rename breaks it silently. The two size tests use different base commits: the characters test (launch-failed-355) uses da2075b5 and the words test (containerized-merge-wording-189) hard-codes 8bd30a42, which the rule's command also hard-codes. Put both base commits, values unchanged, in one plain file beside the tests that both tests and the rule's node -e command read (for example JSON), and change the rule's command to read it. Never move a base commit: the rule says that needs the user's agreement. Tests and rule only; no plugin change.

## Acceptance criteria

- [ ] Both base commits are defined once in a plain file, with their current values, and both size tests read them from it
- [ ] The rule's headroom command reads that file, not a pattern match, and prints the same figures as before
- [ ] Both size tests pass

## Touched surfaces

- apps/maestro/test/core/launch-failed-355.test.ts, containerized-merge-wording-189.test.ts and a new plain base-commit file
- .claude/rules/maestro-manager-size-caps.md (may be the user's hand)
- parallel OK with all; no plugin change

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q050 (2026-12-21T18:34:34.382Z)

Question:

> Blocked Maestro command (container sandbox), task 390:
>
>   node /home/superadmin/gits/maestro/.claude/scripts/maestro-task-status.cjs --project /home/superadmin/gits/maestro worktree 390-the-manager-size-caps-rule-and-both-size-tests-read-their-base-commits-from-one-plain-file.md
>
> It stopped before any git step: /home/superadmin/gits/maestro/.git/config.lock is a leftover empty, read-only file (likely a sandbox placeholder). Nothing was changed. Its suggested fix, for the host:
>
>   ! rm -f '/home/superadmin/gits/maestro/.git/config.lock'
>
> Needed decided: (a) remove the lock on the host so I can re-run worktree, or (b) proceed in my existing worktree /home/superadmin/gits/maestro-task-390 (branch task-390, clean) without the worktree adopt step.
> If unanswered I wait; I dispatch nothing until the worktree step is settled.

Answer:

> The user removed the .git/config.lock leftover on the host and the manager's long-running watch is stopped. Option (a): re-run your worktree command now, alone, and continue. Do not proceed without the worktree step; if it stops on the lock again, report the output.
