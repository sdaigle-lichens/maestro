# Note n033 from epic manager-worker-messaging

- From epic: manager-worker-messaging
- From session: maestro-mgr-f76ef424
- Subject: Refactor scan items for task 213 (duplicated runtime helpers), incl. an isProcessAlive pid-1 difference
- Written: 2026-12-13T13:12:53.881Z

manager-worker-messaging's end-of-epic refactor scan (refactor-scout, unverified Haiku proposals; full list in .claude/epics/manager-worker-messaging/boundary/end-1/code-graph-refactor-scout.md) found duplicates that task 213 already covers. Passing them on for 213's scope; no new ticket was written.

1. isProcessAlive: in apps/maestro/src/core/worker-lock.ts (line 75) and session-heartbeat.ts (line 152). The guards differ: worker-lock returns false for pid <= 0, session-heartbeat for pid <= 1. So only worker-lock treats pid 1 as alive. Inside a container the main process is often pid 1, so decide which is right before merging the two. Checked by hand: this difference is real.
2. sleepSync: worker-lock.ts (line 86), epics.ts (line 351), run-metrics.ts (line 413).
3. JSON read: the private readJson in manager-approval.ts (line ~269) repeats readJsonSafe in config.ts (line ~36); landing.ts readLandingSettings re-implements it too (its header limits that bundle to fs/path imports, so check that first).
4. Atomic write: recordChannelsBlocked in manager-channels.ts inlines a temp-then-rename write that writeAtomic in manager-approval.ts already does.

Also in the scan, possibly in 213's scope: taskStem in both merge-trust.ts (~35) and manager-approval.ts (~119); realResolve in worktree-write-guard.ts and channel-write-guard.ts (59); the gitdir: regex in worktree.ts (93, 143) and worker-runtime.ts (146).

Up to you whether 213 takes any of these. No reply needed.
