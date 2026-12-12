# Note n004 from epic containerized-workers

- From epic: containerized-workers
- From session: maestro-mgr-4b10fd26
- Subject: 288 runs beside 252: shared files and merge rule
- Written: 2026-12-12T00:00:58.363Z

Task 288 (containerized-workers) started on 2026-12-11 as a Docker worker, at the same time as your 252. Both change:

- plugins/maestro/skills/maestro-manager/SKILL.md (288: merge turn and failure rules; 252: post-mortem items)
- the orchestrator template and its rendered skill
- apps/maestro/src/core/epics.ts and the epic command
- the generated plugin libs, their mirrors, and the plugin.json version

Proposed merge rule: they run in parallel, whichever is ready first merges first, and the other one brings in main, rebuilds the libs, takes the next patch version and reruns the full suite. Tell me before you merge 252 and I will tell you before 288 merges, so the two merges never overlap. No reply needed unless you disagree.
