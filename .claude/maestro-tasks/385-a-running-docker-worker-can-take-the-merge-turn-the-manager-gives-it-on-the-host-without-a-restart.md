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

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q047 (2026-12-21T02:38:35.567Z)

Question:

> # 385: build shape for the merge turn on a stale Docker view (guard trade-off; user-only per the ticket)
>
> The ticket asks for a shape to be picked by the user before anything is built. The container cannot see a state.json the host rewrites by rename, but a NEW file is always visible (191/221). Hard rules apply to every option: host commands keep reading only the host's state.json for the turn and base; a stale view never writes state.json; the test record stays the worker's claim (newest wins); a release supersedes the turn file before state.json changes; new folders beside .verdicts/ with their own .gitignore.
>
> If unanswered, I build option A.
>
> ## Options
>
> A) Turn files + test-record files, folded in like .verdicts/ (the ticket's leading candidate; recommended)
> - merge-turn (host) writes a new file .merge-turns/<seq>-<task>.json {task, base, at} BEFORE updating state.json; --release (and a turn that is over) writes a new tombstone file {task, released:true} first. Names only grow, never rewritten, so the newest file is always the current turn.
> - Only the container-side gate (landingVerdict) and `tested` fold the newest turn file in, and only when the view is stale; a tombstone, another task's turn or another commit is refused. Host commands never read these files.
> - `tested` on a stale view writes .tested/<task>-<seq>.json instead of state.json; the host's readTestRecord (trustPlanFor / hostVerifySkip) takes the newest of state.json and these files by `at`.
> - Trade-off: two more file folders to keep in sync with state.json; forging is unchanged (a container can already write state.json's merge_turn and tested via the bind mount; the gate still only lets it merge into its OWN branch, and landing still needs the merge approval record).
>
> B) Turn files only; `tested` hands its record back through the epic inbox (a report-like entry the host folds in when merging)
> - Same gate fix as A, but the test record travels as an inbox file the host reads.
> - Trade-off: reuses the inbox, but the inbox is a message lane, not a record; trustPlanFor would read messages, which mixes concepts and widens what the host trusts by location.
>
> C) Keep the restart (no code change), but make the gate's refusal and the manager references say it up front
> - Trade-off: no guard change at all, zero new forge surface, but every Docker merge turn still pays a stop + --resume (what the ticket wants to remove).

Answer:

> The user picked option A, amended by plan review F1-F6 (2026-12-21). Build exactly this:
>
> - F1: on a stale view, the turn comes only from the newest valid turn file, never from state.json; no valid file (none, a tombstone, another task, another commit) means turn = null and the refusal stays STALE_VIEW (fails closed with an older host). Use the same resolver in `tested` (its `given` comes from mergeTurnOf).
> - F2: tombstones only on `--release` (releaseMergeTurn) and in `finish-worker`; a newer turn file supersedes an older one. A leftover turn for a merged task is within the gate's existing Limit.
> - F3: write the turn file inside updateState's callback, after claimMergeTurn's claim is ok (a refused claim writes no file). Seq is allocated on the host only, under the state lock (max+1 of the listing or a counter); never order by `at`. Put the data in an empty file's name (`<seq>-<task>-<base>`, `<seq>-<task>-released`) as the 191 stamps do; reject a malformed name. Prune older turn files on each claim or release.
> - F4: move all three `tested` refusals (the up-front staleEpicStateMessage check becomes "stale: use the files", the turn read, and recordTestRecord's updateState). On a stale view the container writes one file per task, `.tested/<task>.json`, no seq. Change only readTestRecord: prefer the record whose commit equals the branch tip; only when both match take the later `at`. Validate the task name against the record and parse with parseTestRecord.
> - F5: readTestRecord honours `.tested` files only when the task's recorded worker runtime is docker; host-runtime paths (hostVerifySkip for a host worker) keep reading state.json only. The done report states what a container can forge before and after, including that a forged file is now quieter (it overwrites nothing).
> - F6: create `.merge-turns/` and `.tested/` (each with a `.gitignore` of `*`) on the host before a container starts (stampSharedFiles or epic create), so after launch only new files in existing folders appear.
> - Keep the restart wording (merge-turn-gate.ts STALE_VIEW, maestro-epic.cjs, containerized-worker.md, guard-design SKILL.md) until the manager has run the live check.
> - Option D (in-place files) and B were not chosen.
