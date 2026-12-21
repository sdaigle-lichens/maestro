# A running Docker worker can take the merge turn the manager gives it on the host, without a restart

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today, when the manager runs `merge-turn <task> --base <sha>` on the host while a Docker worker is running, the landing gate (PreToolUse; maestro-approval-guard.js landingVerdict supplies the facts, merge-turn-gate.ts decides) refuses the worker's handed `git merge` with STALE_VIEW ('this container shows an old copy of the epic's state, so the merge turn cannot be read here'), and the manager must stop the worker and relaunch it with --resume. Seen on 383 (q046, post-mortem p073). Every Docker worker's merge turn pays this restart.

Cause (plan-reviewed): the turn is already read loosely (epics.ts mergeTurnOf uses readEpicStateLoose), so this is not a strict-read bug like 383. The container cannot see the host's rewritten state.json: the host writes it by stamp then atomic rename, and Docker Desktop keeps a renamed file's old content in a running container (shared-stamp.ts header; docker-workers.md, section 191). Once the host writes state.json after launch, the view stays stale for the rest of that container's life. A brand-new host file is visible: 221's `.verdicts/` files (epics.ts persistVerdict / verdictFileEntries, folded in by looseViewOf) are the precedent to extend, not a second mechanism to invent.

The whole turn refuses on a stale view today, not only the gate:
- `maestro-task-status.cjs tested` refuses up front (staleEpicStateMessage, around :3019) and again in recordTestRecord's updateState (assertFreshShared). 383's audit row that lists recordTestRecord as 'never runs in a container' is wrong and is corrected here.
- The host's `docker-merge` reads the test record only from the host's state.json (readTestRecord in trustPlanFor and hostVerifySkip), and `merge` refuses when it is missing (task-queue landing.md).
So the fix covers three things: the gate reading the turn, `tested` recording its result without rewriting state.json, and the host merge finding that record. The merge approval request and the `Merge request:` report already work on a stale view thanks to 383; do not re-audit them.

Shape: before building, propose it as a question with options. It is a guard trade-off, so the manager escalates it to the user (user-only list), and the worker builds only the shape the user picks. The leading candidate: a turn file written by `merge-turn` on the host, and a test-record file written by `tested` on a stale view, each folded in the way verdicts are. Hard rules for any shape:
- Only the container-side gate and `tested` read the turn file; host commands keep reading the host's own state.json for the turn and base.
- The test record the host folds in stays the worker's claim, exactly as today (landing.md); the newest wins.
- A release or a finished turn removes or supersedes the turn file before state.json changes, so a stale view never acts on a released or older turn.
- New files sit beside `.verdicts/` with their own .gitignore.
- A stale view still never writes state.json (191/221).
The landing gate is a guard: follow guard-design (fail closed, judge by effect, trust nothing by name). The done report states what a container can forge before and after; today it can already forge state.json's merge_turn and the test record, since .claude/epics is a writable bind mount.

Includes code, tests (a simulated stale container view as in the 191 and 383 tests), the regenerated plugin libs and .claude/scripts mirrors (the user's `! pnpm --dir <worktree> refresh:runtime`), a plugin.json patch bump, and doc updates where the rule changes: guard-design's stale-view rule and its Limit, task-queue landing.md on where `tested` writes, and containerized-worker.md 'Its merge turn' plus docker-workers.md on the restart step. Keep the restart wording until the manager has run the live check below.

## Acceptance criteria

- [ ] A simulated-stale-view test shows a turn given on the host after the view went stale lets the handed `git -C <worktree> merge <base>` through the gate; the same test is refused on the code before the change
- [ ] The same stale-view setup shows `tested <task> --base <base>` records its result without rewriting state.json, and the host's merge (trustPlanFor / hostVerifySkip) finds that record
- [ ] A stale view still refuses wherever 191 and 221 require it; the existing merge-turn-gate, 191 and 221 tests stay green; a released turn, a turn file left after release, a turn for another task and a turn naming another commit are refused
- [ ] Host commands still take the turn and base only from the host's state.json, shown by a test
- [ ] The done report lists what a container could forge before and after the change
- [ ] The done report gives exact host steps for a live check (give the turn to a running Docker worker on the new plugin version; it merges, runs tested and asks for the merge approval with no resume); the manager runs them on the next Docker worker's merge turn before the restart wording is removed from the manager references
- [ ] Full verification green at the landing

## Touched surfaces

- plugins/maestro/scripts/maestro-approval-guard.js (guarded; landingVerdict supplies turn and staleView)
- apps/maestro/src/core/merge-turn-gate.ts (guarded)
- apps/maestro/src/core/epics.ts (guarded; claimMergeTurn, releaseMergeTurn, mergeTurnOf, recordTestRecord, readTestRecord, looseViewOf, verdict-file helpers)
- plugins/maestro/scripts/maestro-task-status.cjs (tested, trustPlanFor, hostVerifySkip) and maestro-epic.cjs merge-turn paths
- new tests beside the 191, 221 and 383 stale-view tests
- plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors (generated)
- plugins/maestro/.claude-plugin/plugin.json (patch bump; whoever merges bumps)
- .claude/skills/guard-design/SKILL.md (stale-view rule and Limit), .claude/skills/task-queue/sub-concepts/landing.md (where tested writes) - only where the rule changes
- plugins/maestro/skills/maestro-manager/references/containerized-worker.md ('Its merge turn') and docker-workers.md - only after the live check
- after 383 (builds on its approval-request fix; same files: epics.ts, maestro-epic.cjs, libs, plugin.json); parallel OK with 380 and 381

## Blocked by

- `383-a-docker-worker-s-approval-request-no-longer-refuses-as-out-of-date-after-the-manager-records-a-verdict-or-answer-on-the-host.md`
