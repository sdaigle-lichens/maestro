# Post-mortems are recorded without asking, and the manager presents the epic's unreviewed items on request

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Epic manager-worker-messaging. Goal: the end of a task never waits on the user for a post-mortem. (1) Every worker of an epic runs its post-mortem itself, from its own session log, as the last step before its done report, because the log is deleted when the session ends. It records the items without asking the user anything and without applying any fix. It does not send the user to `/maestro-post-mortem` or ask the manager to offer one. (2) The manager records its own items the same way as they happen, for problems a worker cannot see: a host merge blocked by the sandbox, a stray write into the main checkout, a step that had to be handed to the user with `!`, an escalation that should not have been needed. (3) Items are stored per epic through `maestro-epic.cjs`, never hand-edited. Each item records its source (task and worker, or the manager), its date, a short description, the evidence, and a status: unreviewed, or the user's decision (fix, explore the cause, create a task, drop). (4) When the user asks the manager to review the post-mortem items, the manager shows only the unreviewed ones, as one aggregated list. Items that come back across tasks are grouped and counted, the list is sorted by priority, and each comes with the manager's recommendation (how to fix, explore the cause, create a task, drop). Before recommending a fix, the manager checks it against earlier decisions (task 224's check). The user's decisions are recorded, so a decided item is not shown again, and a fix to skills, rules or settings is made only after the user chooses it. (5) Moved to task 280 (ticket review, 2026-12-10): the manager closing a finished Docker worker's herdr tab is a separate change, blocked by this one. 238 is merged and its point (3) was dropped in favour of this task (238's Manager direction, note n020), so nothing of 238 needs undoing; leave the maestro-manager skill's post-merge order to 280. Code in epics.ts and the plugin entries, the orchestrator template (the worker's end step) and the rendered skill, the maestro-post-mortem and maestro-manager skill texts, tests, generated libs and mirrors, and a plugin version bump (minor if a new command is published, otherwise patch).

## Acceptance criteria

- [ ] A worker of an epic records its post-mortem items before its done report, without asking the user and without applying a fix
- [ ] The manager can record its own items, and every item carries source, date, description, evidence and status
- [ ] "Review the post-mortem items" shows only unreviewed items, grouped and counted when repeated, sorted by priority, each with a recommendation; the user's decisions are recorded and decided items are not shown again
- [ ] Full suite green, parity test green, plugin version bumped

## Touched surfaces

- apps/maestro/src/core/epics.ts and plugin-entries/maestro-epic.ts (post-mortem items storage and commands)
- the orchestrator template (worker's end step) and the rendered .claude/skills/maestro/SKILL.md
- plugins/maestro/skills/maestro-post-mortem/SKILL.md (shared with 224)
- plugins/maestro/skills/maestro-manager/SKILL.md (shared with 238 and every task of this epic)
- plugins/maestro/scripts/lib/*.cjs (generated) and .claude/scripts mirrors
- plugins/maestro/.claude-plugin/plugin.json (version)
- 224, 238, 248, 249, 250 and 251 (auto-spawn) are merged. 280 follows this task; 247 is parked

## Blocked by

- `224-the-post-mortem-skill-checks-a-proposed-fix-against-earlier-decisions-and-says-how-to-digest-a-stopped-worker-s-session.md`
- `238-a-merge-refused-for-a-host-side-reason-no-longer-tells-the-worker-to-fix-it-and-names-the-paths-the-worker-s-worktree-and-session-log-are-kept-until-the-post-mortem-and-cleanup-and-a-resumed-worker-records-its-new-pane.md`

## Manager direction

- (m007, round 1, on-track) No recorded post-mortem item may ever be lost or silently overwritten: several workers and the manager record into the same epic at the same time, and a Docker worker can hold a stale view of a file the host replaced (task 191's protection refuses that for the epic's `state.json`; the item store needs the same outcome). The worker's session log is gone afterwards, so a lost item cannot be rebuilt.
- 288 (containerized-workers) is merged into main (f1ba82c9), so this replaces the earlier note about it. It changed the same skill, template, `epics.ts` and generated files. Order of work from here:
  1. Finish and review on the current base. Run only targeted tests (this task's test file, the epic tests, parity), no full suite. Do not rebase, merge main or bump the version yet.
  2. Ask for the commit approval, and say in the report that only targeted tests ran.
  3. After that commit, report that you are ready and wait for the merge turn. The manager gives it with the exact main commit to bring in. Only then bring in that commit (rebase; a merge of main is known to be refused by the landing gate during the merge turn). If the rebase is refused too, report the exact message and stop, with no workaround.
  4. In the merge turn, keep the behaviour of both 288 and this task in every shared file, take the next patch version above main's (0.16.55 if main is still at 0.16.54: both sides currently say 0.16.54, so git shows no conflict), rebuild the generated libs and mirrors, and run the parity test.
  5. Then run the full suite once, through the `tested` command described in the `land-the-task` skill of the new main, and ask for the commit and merge approvals on that commit.
