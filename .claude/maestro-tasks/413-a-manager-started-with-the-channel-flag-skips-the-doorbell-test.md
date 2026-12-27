# A manager started with the channel flag skips the doorbell test

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today every `watch_epic` call sends a test event, and the manager skill makes the manager start a 30-second background `watch` timer and wait for that event before it counts the doorbell as working (task 247). On a session started with the channel flag this costs up to two extra wake-ups at every open and relaunch. The user decided on 2026-12-27 to drop the test when the server sees the flag and no organization block is recorded.

This changes the channel server's code and its messages, the published manager skill, the end line of the `watch` command (a message in source code), tests, this repo's developer skills and the plugin version, and regenerates the plugin libs.

**The rule, decided by the channel server from the flag state it already reads and the recorded block (the `channel-blocked` record, read with the existing `readChannelsBlocked`, which the plugin's epic library already exports; the record lives in the main checkout):**

| Case | Test event | What the result tells the manager |
| --- | --- | --- |
| Flag ON, no block recorded, first call for this scope in this server run | none | the doorbell is taken as working: no timer, no `watch`, end the turn |
| Flag ON, block recorded | sent | prove it with the test and timer, as today; an arriving test clears the record |
| Flag UNKNOWN | sent | prove it with the test and timer, as today |
| Flag OFF | none | arm the fallback `watch` now and give the user the launch command, as today |
| `watch_epic` called again for a scope already watched, flag ON or UNKNOWN | sent | prove it with the test and timer |

The last case is the recovery path: a manager that finds a waiting entry no event announced calls `watch_epic` again, and that call tests delivery. A relaunch starts a new server run, so its first call is a first call. With the flag OFF, a repeated call behaves like the first.

Every case keeps what does not concern the test: the inbox is polled, waiting entries are listed in the result and announced as events, and the safety line is in every successful result. No guard, approval or permission-relay behaviour changes.

**The accepted risk, to be stated in the developer skill:** the flag does not prove that events arrive. When an organization blocks channels and nobody has recorded it, events are dropped silently and a Docker worker's report waits until the user next writes to the manager. The user accepted this. The skill therefore keeps telling the manager to run `channel-blocked` when the session shows the 'blocked by org policy' startup notice or the user reports a block, and then to arm the fallback. A silent doorbell alone is still never recorded as an organization block.

**Text that states the old rule.** The manager skill's core and its opening reference, the channel server's header comment, tool description, instructions and result lines, and the `watch` end line in epics.ts all say that only a received test event proves the doorbell. Bring each in line with the table, including the core's event table entry that forbids taking `Channel flag: ON` as proof. The skill should follow the server's result and not repeat the whole decision. The core stays within its size limits.

**Precondition.** Task 412 splits the manager skill and moves the doorbell section into its opening reference. Its status can read done before its branch is merged. Before editing, check that the base of this task's branch contains `references/opening.md` in the manager skill; if not, stop and ask for 412 to be merged first.

## Acceptance criteria

- [ ] With the flag ON, no recorded block and a first call for the scope, `watch_epic` sends no test event, and its result says to arm neither the timer nor `watch`
- [ ] With the flag ON and a recorded block, or with the flag UNKNOWN, `watch_epic` sends one test event with a fresh id named in the result, and the result asks for the timed proof
- [ ] With the flag OFF, no test event is sent, and the result gives the launch command and says to arm the fallback
- [ ] A repeated `watch_epic` call for a scope already watched, with the flag ON or UNKNOWN, sends a test event and asks for the timed proof
- [ ] In every case waiting entries are still listed and announced, new entries are still announced once, and the safety line is in the result
- [ ] The block record is found when it sits in the main checkout and the server runs with that checkout as its project root; a missing or malformed record counts as no block
- [ ] The manager skill (core and references), the channel server's texts and the `watch` end line agree with the new rule, and none still says that only a test event counts or that the flag is never enough
- [ ] The skill still tells the manager to record a block on the startup notice or the user's word and then arm the fallback, and never to record one for a silent doorbell alone
- [ ] Tests cover the five cases against the real channel server process; the tests that pin the 247 rule are updated to the new rule, not deleted, and the manager skill's size tests pass with no base commit moved
- [ ] The developer skills that describe the test event state the new rule and the accepted risk
- [ ] The plugin libs are regenerated, the plugin's patch version is bumped once, and the parity test passes once the user has run `pnpm refresh:runtime`
- [ ] The done report gives the user the steps of a live check after landing and updating: open an epic with the channel flag, see no test event and no timer, let the manager go idle, and see a real report wake it

## Touched surfaces

- plugins/maestro/scripts/maestro-epic-channel.cjs (no .claude/scripts mirror)
- plugins/maestro/skills/maestro-manager/SKILL.md and references/opening.md
- apps/maestro/src/core/epics.ts (the `watch` end line)
- plugins/maestro/scripts/lib/*.cjs (generated) and their .claude/scripts mirrors
- apps/maestro/test/core/epic-doorbell-246.test.ts, epic-doorbell-246-qa.test.ts, epic-doorbell-247.test.ts, epic-doorbell-337.test.ts, and any other test that pins the old wording
- .claude/skills/maestro-architecture/sub-concepts/epics-and-workers.md, .claude/skills/task-queue/sub-concepts/docker-workers.md
- plugins/maestro/.claude-plugin/plugin.json (version, patch; whoever merges bumps)
- Overlaps 412 on the manager skill, the channel server, epics.ts and plugin.json: runs after 412 is merged

## Blocked by

- `412-the-manager-skill-is-a-core-of-at-most-14-000-characters-that-survives-compaction-with-its-procedures-in-reference-files.md`

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q086 (2026-12-27T12:10:51.890Z)

Question:

> # 413: please have the host run the runtime refresh in this task's worktree
>
> Task 413's plugin changes are complete and reviewed: the channel server, the manager skill, the `watch` end line in epics.ts, the regenerated `plugins/maestro/scripts/lib/maestro-epic.cjs`, and plugin.json bumped to 0.16.165. This container's `.claude/scripts` are read-only, so the mirror refresh has to run on the host.
>
> **Needed:** please relay this exact command to the user, to run on the host:
>
>     ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-413 refresh:runtime
>
> Do not use a plain `pnpm refresh:runtime`: it would refresh the main checkout instead of this worktree.
>
> **Why:** `parity.test.ts` has 2 failures, and both name only the stale `.claude/scripts/lib/maestro-epic.cjs` mirror. The reviewer confirmed this, and the refresh fixes it.
>
> **After the reply:** I re-run the parity test and the affected tests, then send the commit approval request.
>
> **If unanswered:** I commit without the refreshed mirror and report the parity test as left to the host refresh. I would rather not do that, because the mirror belongs in the same commit.

Answer:

> The user has run pnpm refresh:runtime for your worktree. On the host, .claude/scripts/lib/maestro-epic.cjs is now identical to the plugin lib. Rerun the parity test and the affected tests, then request the commit approval.
