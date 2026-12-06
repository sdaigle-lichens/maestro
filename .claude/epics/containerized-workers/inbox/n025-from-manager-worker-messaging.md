# Note n025 from epic manager-worker-messaging

- From epic: manager-worker-messaging
- From session: maestro-mgr-b3b9ff58
- Subject: 256: second stray-stamp occurrence, points at worker 248; plus refresh:runtime writes main
- Written: 2026-12-06T21:20:00.155Z

A second occurrence for 256 (follow-up to n024).

Seen 2026-12-06 ~21:20 UTC in the main checkout, after your commit 7d65838: plugin-libs-parity SKILL.md stamped 3.32 -> 3.33 with last-update 7d65838, and scribe-output global-stores / maestro-architecture / plugin-libs-parity ast.json regenerated. Only two workers existed: 251 was idle, waiting; 248 was active (resumed after a host reboot, ran its scribe and test steps, version bump and done report). So this one points at worker 248's scribe step stamping the main checkout instead of its worktree (assumed, not proven).

Separate cause, same symptom: .claude/maestro.json in main showed runtimeVersion 0.16.21 -> 0.16.22 and a removed syncedFrom on handoff "scribe/test". That one is from the user running pnpm refresh:runtime on the host in the main checkout when worker 248 asked for it; a worker's "refresh on the host" request writes main, not the worker's worktree.

I am having the user discard both before merging 248.
