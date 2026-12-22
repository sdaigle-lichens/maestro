# DONE by task 388: a live sandbox placeholder at .git/config.lock is not reported as a leftover to delete

**Closed: done by task 388** (the up-front stop now runs only for a command that writes `.git/config`, after a bounded wait, with the running sandboxed command named first and the `rm -f` last; a Docker worker's merge sets aside, merges and restores in one exempt command). Kept as the record of the request. Originally: not in the queue, so nothing can start it. The user asked for the draft on 2026-12-11 and does NOT want it
run after 288: they are first checking whether channels (no background watch) make the problem stop.
Before it is written as a ticket: the plan review (the epic has ready and running tasks), then the user's yes.
Drop it if the problem stops once managers run without a watch.

## What to build

`merge`, `mark-merged`, `worktree` and `sync` stop when `.git/config.lock` is an empty, read-only regular file
(`282`), call it "a leftover" and tell the user to `rm -f` it. On 2026-12-11 the file was live, not left over: it
existed while a manager's inbox `watch` ran under Monitor (a long sandboxed command) and was gone within seconds of
stopping that watch. Worker 288 was blocked by it (q039) and the user was handed an `rm` that was not needed.

Change the check so that a placeholder held by a running sandboxed command does not block an unattended worker or
send the user to delete a file:

1. Look again for a short, bounded time before stopping, since a short sandboxed command releases it by itself.
2. If it is still there, say that a running sandboxed command, such as a manager's inbox watch, most likely holds
   it, and that the fix is to let that command end or have its owner stop it, then run this command again. Offer
   the `rm -f` only as the last resort, for when no sandboxed command or git command is running.
3. Find out which of the four commands write `.git/config` at all. One that does not should go on with a one-line
   notice instead of stopping. Assumed, unverified: `sync` is one of them.

The script still never deletes the file. Code, tests, the skill text that describes the check, regenerated copies
and a plugin version bump are all in scope.

Out of scope: retiring the manager's watch. Task 247 (epic `manager-worker-messaging`, parked until channels are
proven) owns that, and it removes the cause seen here. A session whose channel does not work keeps its watch, and
any other long sandboxed command may cause the same file (assumed, unverified), which is why this check may still
need the change.

## Acceptance criteria

- [ ] A placeholder that disappears during the bounded wait does not stop the command (test)
- [ ] A placeholder that stays stops only a command that writes `.git/config`; the message names a running sandboxed command first and `rm -f` last (test per command)
- [ ] The done report lists, for each of the four commands, whether it writes `.git/config` and how that was checked
- [ ] The file is never deleted by the script; a non-empty or writable file, a device and no file behave as before (existing 282 tests kept)
- [ ] The `task-queue` and `maestro-architecture` skills describe the new behaviour
- [ ] Full suite and parity test green, plugin version bumped

## Touched surfaces

- plugins/maestro/scripts/maestro-task-status.cjs (`configLockProblem`) and its `.claude/scripts` mirror
- apps/maestro/test/core/landing-cleanup-282.test.ts
- .claude/skills/task-queue, .claude/skills/maestro-architecture
- plugins/maestro/.claude-plugin/plugin.json (version)
- Overlaps 288 and 284 in maestro-task-status.cjs: never parallel with 288; merge order against 284 to settle when it is written

## Blocked by

- 288
