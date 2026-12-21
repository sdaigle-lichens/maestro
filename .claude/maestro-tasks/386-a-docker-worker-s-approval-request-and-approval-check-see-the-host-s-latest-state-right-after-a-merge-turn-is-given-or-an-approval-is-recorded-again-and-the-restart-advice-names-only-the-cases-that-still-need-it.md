# A Docker worker's approval request and approval check see the host's latest state right after a merge turn is given or an approval is recorded again, and the restart advice names only the cases that still need it

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Two stale-container-view cases are left after 383 and 385 (post-mortem p080, p082). (1) p080: right after the manager gave 381 its merge turn on the host (a host rewrite of the epic's state.json), 381's approval-request at the commit stop refused with 'epic state.json out of date in this container'. The approval-request path already reads the epic state loosely in several places, so the cause is assumed, unverified: first try to reproduce it on current main with a test that simulates the stale view as the 191/383 tests do, after a merge-turn write. If it reproduces, fix it with a test that fails before and passes after. If it does not, the done report names the actual source (for example an older runtime copy the container ran, the hook, or another path), with evidence and the host steps that confirm it, and no code is forced into a path that was not at fault. (2) p082: the manager recorded a commit approval for 380 at one commit, then again at a new commit in the merge turn. The host overwrote the same approval record file for that task and stop, and the running container kept reading the old content, so approval-check said NOT APPROVED (wrong-commit) until a --resume restart. The pending escalation file for a stop is rewritten in place the same way. Every reader of these files must see the newest one on a running container: approval-check, approval-request, the landing approval gate, and the --unreachable escalation read. Choosing the record's new shape (for example a file per commit, or another way) changes what the approval gate trusts: propose the shape as a question that goes to the user through the manager before building, as 385 did, under these hard rules: signatures are still verified, a stale view never acts on an older record, and a host on an older plugin fails closed. Then, now that the manager's live check of 385 passed (381's merge turn: merge and tested with no restart; EPIC.md '385 shape' line), narrow the 'stop the worker and relaunch with --resume' advice in the refusal texts, the epic CLI output, the manager references (containerized-worker.md, docker-workers.md) and guard-design, including messages in source code: keep it, and name the case, wherever a resume is still the right answer after this task (for example a host on an older plugin, a missing or tombstoned turn file), and remove it elsewhere. A guard-design SKILL.md edit the sandbox cannot write is handed to the user as exact text in the done report. Manager SKILL.md and references stay within .claude/rules/maestro-manager-size-caps.md. Code, tests, plugin libs and mirrors (the user's pnpm refresh:runtime), and a plugin.json patch bump.

## Acceptance criteria

- [ ] p080: a reproduction on current main is attempted; if it reproduces, a simulated-stale CLI test of approval-request at the commit stop right after a merge-turn host write fails before the fix and passes after; if not, the done report names the actual source with evidence and host steps to confirm it
- [ ] The record shape was put to the user through the manager before it was built, and the chosen shape is recorded in the task
- [ ] With a stale container view, after the host records a commit approval for a second commit of the same task and stop, approval-check, approval-request and the landing approval gate each find the newest record without a restart (a test each)
- [ ] The --unreachable path finds the newest pending escalation on a stale view (a test)
- [ ] Signatures are still verified; a stale view never acts on an older record; a host on an older plugin fails closed (tests)
- [ ] A really stale view still refuses wherever 191, 221, 383 and 385 require; their tests stay green
- [ ] Every remaining 'relaunch with --resume' instruction names the case that still needs it; the others are removed
- [ ] The done report gives exact host steps for a live check on a Docker worker: give a merge turn, record a commit approval at two commits, and the worker continues with no restart
- [ ] plugin.json patch bumped; full verification at the landing

## Touched surfaces

- apps/maestro/src/core/epics.ts (guarded)
- apps/maestro/src/core/manager-approval.ts (guarded)
- plugins/maestro/scripts/maestro-approval-guard.js (guarded)
- apps/maestro/src/core/merge-turn-gate.ts (guarded)
- plugins/maestro/scripts/maestro-epic.cjs or its plugin-entries source (guarded)
- plugins/maestro/skills/maestro-manager/references/containerized-worker.md, docker-workers.md (size caps)
- .claude/skills/guard-design/SKILL.md (may be the user's hand)
- tests
- plugin libs and .claude/scripts mirrors (generated)
- plugins/maestro/.claude-plugin/plugin.json (version)

## Blocked by

None — can start immediately
