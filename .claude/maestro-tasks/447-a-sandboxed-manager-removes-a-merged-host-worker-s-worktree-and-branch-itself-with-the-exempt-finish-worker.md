# A sandboxed manager removes a merged host worker's worktree and branch itself with the exempt finish-worker

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

After a host worker's task is merged and the user has confirmed its session is stopped, the user still has to remove the task worktree and branch by hand with a `!` command. The sandbox keeps `.git/worktrees` read-only, and the pinned, sandbox-exempt form of `finish-worker` (task 330) refuses host workers. The user asked for the manager to do this cleanup itself (30 December 2026).

This is a code change to the epic command and its gate, with tests, the maestro-manager skill's cleanup text, the installer's sandbox reference, the concept skills, the generated plugin libs and a plugin patch version bump.

**Seen.** On 30 December 2026, in a project whose settings already list the `finish-worker` exclusion, the plain `finish-worker` recorded a host worker as finished, could not remove the worktree (EPERM), and printed raw git commands for the user.

**Cause (read in the code).** Two places limit the exempt form to Docker workers: its gate (`exemptFinishCheck`) refuses a worker not recorded as docker and a launch record that says host, and the plain `finish-worker` passes the exempt command to its failure message only for a Docker worker. The cleanup reference also says a worktree is never removed from the manager's session, then that `/maestro-update` lets the manager run these commands itself next time. The second is not true for a host worker's worktree.

**No reason for the refusal is recorded (checked 30 December 2026).** Task 330 made refusing a host worker an acceptance criterion. Its ticket, reports and notes, the epic decision files, the guard-design notes and the related tickets (280, 289, 310, 331, 339) give no reason. Ticket 280 only says that the manager never closes a host worker's session, which this task keeps. Do not search again.

**Change.**

1. The exempt `finish-worker` accepts a host worker when the epic records that worker as finished. The plain `finish-worker` sets that record, and the manager runs it only once the user confirms the session is stopped. A host worker not recorded as finished is refused, and the message says to have the session stopped and run the plain form first. The finished record must not outlive a relaunch, since nothing clears `finished_at` today: a host worker is also refused while any worker recorded for the same task is unfinished (a task relaunched under a new name), and recording a worker again under the same name (`addWorker`, a relaunch) clears its `finished_at`. Check every caller of `addWorker` first, so that only a real launch or relaunch clears it.
2. Every other check stays for both runtimes: recorded worker, task recorded as merged, branch merged into the main checkout's HEAD, the task's own verified worktree, run from the main checkout only, nothing forced. An unreadable launch record still refuses. So does a disagreement between the epic record and the launch record about the runtime. A missing launch record is the normal case for a host worker (only the Docker launcher writes one) and passes when the epic records the worker as `host`. A worker recorded with no runtime is still refused. The exempt form still runs git only: no teardown, no project command, no epic record change.
3. When the plain `finish-worker` cannot remove a host worker's worktree or branch, it names the exempt command, as it does for a Docker worker. When the exclusion is not in effect, that command is printed with `! ` for the user. The worktree teardown's behaviour and its hand-over line do not change, and the message that names the exempt command for a host worker still says when the teardown already ran, or ran and failed (`afterFailedRemoval` says it today; the exempt message drops it).
4. The cleanup reference and the manager skill tell the manager to run the printed exempt command itself for a host worker, and give the user a line only when it starts with `! `. Asking the user to stop a host session stays: the manager never closes it or types into it.

5. (User decision during the run, 30 December 2026.) When the launch record disagrees with the epic record about a host worker's runtime (a task that ran in Docker first, then on the host), the exempt form still refuses. The plain `finish-worker` then does not name the exempt command, which could only refuse: it prints the raw git commands (`worktree remove` without force, `branch -d`) as `! ` lines for the user, only for what is still left to remove. Covered by a test.

6. (User decision during the run, 30 December 2026.) The exempt form refuses a host worker when the `workers` of any scope's `state.json` is not a list of objects, with a clear message naming the file, and removes nothing. Covered by a test.

**Known limit, accepted by the user (30 December 2026), to record in the guard-design notes.** An unfinished worker recorded with no task is not seen by the check for another unfinished worker, because nothing ties it to the task. Refusing there would let one badly recorded worker block every host cleanup.

**Do not raise `PINNED_COMMANDS_MIN_VERSION`.** The command's form does not change, and a higher floor would turn every pinned command into a `! ` line until each project updates its plugin. An older installed plugin refuses a host worker as it does today. Record this choice in the comment at the constant.

**Known limit, to record in the guard-design notes.** The finished record is in the epic's state file, which a sandboxed session can write, so it is a check against mistakes and not proof that the session is stopped. The merged-branch, own-worktree and no-force checks are what protect work. As today, `git worktree remove` does not refuse because of ignored files.

Out of scope: a host worker's merge (still the user's `!` line), closing a host worker's session, the Docker worker's cleanup, and any new sandbox exclusion (the existing `finish-worker` entry is enough).

## Acceptance criteria

- [ ] The exempt `finish-worker` removes the worktree and deletes the branch (`git branch -d`) of a merged host worker that the epic records as finished (test with real git).
- [ ] It refuses a host worker not recorded as finished and removes nothing; the message says to have the session stopped and run the plain `finish-worker` first (test).
- [ ] It refuses a finished host worker while another worker recorded for the same task is unfinished, and removes nothing (test).
- [ ] A worker relaunched under the same name no longer counts as finished, so the exempt form refuses it (test).
- [ ] A host worker with no launch record is accepted, and a worker recorded with no runtime is refused (tests).
- [ ] For a host worker it still refuses, removing nothing: an unrecorded worker, a task not recorded as merged, a branch not merged into HEAD, a worktree with uncommitted changes, a worktree that is not the task's own, an unreadable launch record, a launch record that disagrees with the epic record, and a run from a task worktree (tests).
- [ ] The existing Docker worker tests pass; only these tests change: those that pinned the refusal of every host worker, and the two `finish-worker` cases in `worktree-teardown-284.test.ts` that pin the raw git branch command (a worktree with changes; a failing teardown with a failing removal). The second still checks that the message says the teardown ran and failed.
- [ ] When the plain `finish-worker` cannot write git's worktree entry for a host worker, it leaves the worktree intact and prints the exempt command, with `! ` when the exclusion is not in effect (tests for both).
- [ ] The exempt form runs no teardown or project command and changes no epic record for a host worker (test).
- [ ] The manager skill and its cleanup reference tell the manager to run the exempt command itself for a host worker, no longer say that a worktree is never removed from its session, and keep the rule that the user stops a host session.
- [ ] The installer's sandbox reference, the workers-and-landing and task-queue notes, and the guard-design notes describe the new rule and its known limit.
- [ ] `PINNED_COMMANDS_MIN_VERSION` is unchanged, and its comment says why.
- [ ] The generated plugin libs are rebuilt, the maestro plugin's patch version is bumped, and the full verification passes at the landing.
- [ ] The done report lists one live check for the user, after the plugin update and `/maestro-update`: a sandboxed manager cleans up a merged host worker without a `!` line.

## Touched surfaces

- apps/maestro/src/core/worker-delivery.ts (exemptFinishCheck)
- apps/maestro/src/core/epics.ts (addWorker clears finished_at)
- apps/maestro/src/core/protected-plugin.ts (comment only)
- apps/maestro/src/core/plugin-entries/maestro-epic.ts (only if an export changes)
- plugins/maestro/scripts/maestro-epic.cjs (exemptFinish, removeTaskCheckout, the finish-worker case)
- apps/maestro/test/core/finish-worker-exempt-330.test.ts and the finish-worker tests, apps/maestro/test/core/worktree-teardown-284.test.ts
- plugins/maestro/skills/maestro-manager/SKILL.md (event table, finished worker row) and references/cleanup.md, references/containerized-worker.md (the Docker worker's worktree and branch section, which cleanup.md points to)
- plugins/maestro/skills/maestro-install/references/sandbox.md
- .claude/skills/workers-and-landing/sub-concepts/host-commands.md, .claude/skills/task-queue/sub-concepts/epics.md, landing.md and docker-workers.md, .claude/skills/guard-design/sub-concepts/pinned-runs.md
- plugins/maestro/scripts/lib/ and .claude/scripts mirrors (generated)
- plugins/maestro/.claude-plugin/plugin.json (version, patch; whoever merges bumps)
- parallel OK with 437, either merge order, the later one brings in main: shared are the generated libs and mirrors, plugin.json, plugin-entries/maestro-epic.ts and the task-queue notes

## Blocked by

None — can start immediately
