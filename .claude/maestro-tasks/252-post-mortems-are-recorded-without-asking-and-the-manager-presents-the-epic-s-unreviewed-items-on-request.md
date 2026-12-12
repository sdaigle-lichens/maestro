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
- 288 (containerized-workers) is merged into main, which changed the same skill, template, `epics.ts` and generated files. The user's instructions (2026-12-12) for the rest of this task:
  1. Tests: run only the test files this task adds or updates. No `just verify`, `just test` or other full run while building, reviewing or before the first commit. This applies to every agent you spawn: say it in their brief, it overrides the agents' and rules' usual "full suite before finishing".
  2. Ask for the commit approval, and say in the report that only the targeted tests ran.
  3. Then rebase your branch on the current main. No need to wait for the manager: this is the user's permission for the rebase, which the landing skill otherwise keeps for the merge turn. Use rebase, not `git merge` (the landing gate refuses that one). If the rebase is refused, report the exact message and stop, with no workaround.
  4. While rebasing, keep the behaviour of both 288 and this task in every shared file. Take the next patch version above main's (0.16.55 if main is at 0.16.54: both sides say 0.16.54, so git shows no conflict). Rebuild the generated libs and mirrors, then rerun this task's tests and the parity test.
  5. When the ticket is complete and rebased, tell the manager and wait for the merge turn. The manager gives the main commit to test against; rebase once more only if main moved. Then run the full `just verify` ONCE, through the `tested` command of the `land-the-task` skill, so that a green result on that commit is also the merge result's. Then ask for the remaining approvals on that commit.
