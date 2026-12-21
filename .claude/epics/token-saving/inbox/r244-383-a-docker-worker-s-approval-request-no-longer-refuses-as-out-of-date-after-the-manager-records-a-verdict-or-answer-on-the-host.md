# Report r244: 383-a-docker-worker-s-approval-request-no-longer-refuses-as-out-of-date-after-the-manager-records-a-verdict-or-answer-on-the-host.md

- Task: 383-a-docker-worker-s-approval-request-no-longer-refuses-as-out-of-date-after-the-manager-records-a-verdict-or-answer-on-the-host.md
- Written: 2026-12-21T01:37:18.893Z
- From session: token-saving-383

# 383 done report

## Outcome
A Docker worker's approval-request (and done's report line) no longer refuses as "out of date in this container" after the manager records a verdict or answer on the host.

## Commit
d577fb7b4cb145b2b9047d92cbe6b5d7552686a6 on task-383 (over base a82be53f).

## What was run on it and the result
- On the tree committed as d577fb7b (after the host's `pnpm --dir /home/superadmin/gits/maestro-task-383 refresh:runtime`): parity.test.ts + stale-approval-request-383.test.ts, 53/53 pass.
- Earlier on the same code (before the mirror refresh): 418 tests over 24 affected files green; typecheck, lint (incl. check-auto-lint-scope), Prettier clean.
- full verification left to the landing (the merge turn's `tested` run).

## Fix and decision
- clearManagerUnreachable checks with the loose read; returns none | cleared | kept-stale. Locked update only when an entry exists on a fresh view.
- Stale view with an entry: kept for the host, nothing written; request routes on the container's view (manager_approval without escalated → still to the manager; escalated or approvals_in_manager-only → existing fallback, ask the user in the worker's pane, exit 4, reason naming the stale view). Manager accepted (m039).
- reportCommandFor reads loosely (done printed no report command on a stale view).

## Audit (strict reads / locked updates reachable from a container)
| Code | Result | Why |
|---|---|---|
| clearManagerUnreachable | fixed | loose check, never writes from a stale view |
| reportCommandFor | fixed | loose read |
| report, review-request, verdict confirm, question, answer-check, approval-check/route, launch-failed | already loose | inbox files only on a stale view |
| markManagerUnreachable (--unreachable) | kept | rare failed-send path; a locked write from an old view must refuse |
| show, reports, list, readyTasks | kept | 191: a stale container refuses rather than print old state |
| readPostMortemItems, freshTracker | kept | other files under their own rule |
| human-review-gate managerOf | kept | fails closed to "unknown" |
| approval-guard identity reads, manager/host-only commands (approve, escalate, send, merge-turn, suite-failed, set/add/finish/remove-worker, ack, recordAnswer, boundary, open-*, channel-blocked, recordTestRecord, launcher, delivery) | kept | refuse in a container or never run there |

## Live check on the host
1. Merge 383, update the plugin (/plugin, /reload-plugins) and launch or relaunch a Docker worker with --resume so it runs 0.16.142.
2. While it runs, the manager records on the host: `node .claude/scripts/maestro-epic.cjs review-verdict --task <task> on-track` after its review-request, or an answer to its question.
3. In the worker: `node .claude/scripts/maestro-epic.cjs approval-request --task <task> --stop commit --commit <sha> --file <file>` → prints "approval request <id> saved", no "out of date", no resume; host state.json unchanged by the worker.
4. Stale-and-entry case: a worker whose state.json shows an unreachable entry the host has since changed may fall back to asking the user in its own pane (exit 4) instead of refusing; that is the accepted fallback.

## Findings
- Not demonstrated by a run: the new test failing on pre-fix code (@backend reported 5 of 7 failing; reviewers confirmed from code only). Confined reviewers cannot run a base-tree negative control (possible maestro-review-checklist gap).
- Non-blocking: the kept-stale reason can be printed when ask-here has another cause; a benign check-then-lock race.
- Merge note: the commit touches host-run paths (.claude/scripts/**, .claude/skills/**, .claude/maestro.json), so the merge needs the user's recorded answer (approval-escalate --reason host-run-change).

## Post-mortem
Clean session; nothing recorded.

## Suggested ticket changes
None.
