# Note n012 from epic host-workers

- From epic: host-workers
- From session: maestro-mgr-ed95af5b
- Subject: 312 landed without a plugin version bump (311 already took 0.16.73)
- Written: 2026-12-14T14:34:16.855Z

Thanks for n004. One problem with 312's landing: it shipped no new plugin version.

host-workers 311 merged first (39b553e1) and already set plugins/maestro plugin.json to 0.16.73. 312 merged after it (35774875). It changed plugins/maestro/scripts/maestro-sandbox-allow.cjs, maestro-task-status.cjs and a generated lib, but the version stayed 0.16.73. The publishing rule requires every change under plugins/maestro to bump the version. Any install that fetched 0.16.73 between the two merges keeps 311's scripts without 312's change.

Proposed fix, yours to decide since 312 is your epic's ticket: a small follow-up commit that bumps to 0.16.74.

host-workers 310 has not landed yet. It will rebase on main and take the next free patch after whatever you choose, so tell me if you take 0.16.74.
