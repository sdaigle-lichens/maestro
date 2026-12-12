# Task 288 review: round 2 (manager direction brief)

Round 2. Redirect m056, quoted point by point:

1. "A missing launch record must not turn a host merge into a Docker merge" (docker record => Docker; no record but epic worker record docker => Docker; neither => today's host merge; unreadable record or folder => refuse and say why). Addressed: resolveMergeRuntime in merge-trust.ts now does exactly this (it did not before); epics.ts mergeRuntimeOf simplified. Tests for each case incl. a task in no epic with no worker record (host merge, verify_command trace present), docker record with epic state altered to say host (still git-only), unreadable record file and unreadable folder (refused with reason and Next step, repo unchanged).
2. "State the remaining gap and remedy". Addressed: landing.md, maestro-architecture and the manager skill state the gap (pre-change worker that also forges its epic worker record) and the remedy (relaunch with --resume on the new version; verified the launch record is written on every launch, before the resume branch).
3. "A Docker task in no epic may refuse only when it really ran in Docker, with a followable next step". Addressed: it refuses only with a docker launch record or docker epic worker record; the printed Next is create <epic> if none, link <epic> <task>, merge-turn, tested, merge again; a test follows these steps and merges.
4. "Prove the merge turn's base step now". Partly: the container reads 0aa43e79 by SHA (newer than launch base d7519726, descends from it) and a read-only merge-tree of it against HEAD is clean. Taking it into the branch needs a commit; the landing gate blocks commits before the commit stop, so I will do it at the commit stop and report.

## Goal
Unchanged: a Docker worker's merge runs only git on the host.

## Deviations
None new. Plugin version stays 0.16.54 (the earlier bump covers the uncommitted set).

## Decisions
None new beyond points 1 to 3.

## Touches
merge-trust.ts, epics.ts, maestro-task-status.cjs, regenerated lib/maestro-epic.cjs, merge-trust-288.test.ts, landing.md, maestro-architecture, maestro-manager skill.

## Sibling impact
Unchanged (252, 284).

## Questions
None.


## Merge plan (task 288, stop "merge")
Merge task-288 at f6e0259343985bf7d91704f2d58afd2e55ac7597 into the default branch on the HOST: the host merge brings main in (nothing is taken in from the container), runs only git for this Docker worker's task (no verify_command, no landing.regenerate, hooks and fsmonitor off), and refuses unless the tested record matches the commit. The manager runs the full suite once on the merged result. The last full run (01:27:56Z) is not a run of f6e0259343985bf7d91704f2d58afd2e55ac7597; later corrections were covered by targeted tests (see report r200). Known gap in r200: the merge-turn gate fix goes to its own host task.
