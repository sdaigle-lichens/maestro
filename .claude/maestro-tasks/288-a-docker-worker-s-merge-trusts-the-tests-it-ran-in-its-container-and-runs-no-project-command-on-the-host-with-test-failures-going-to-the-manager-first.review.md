# Task 288 review: round 1 (manager direction brief)

## Goal
A Docker worker's merge runs only git on the host, trusts the worker's own recorded full-suite run, and routes failures to the manager first (the ticket's five items).

## Deviations
- Merge-path choice does NOT read epic state.json (worker-writable). It reads a host-written launch record under ~/.config/maestro/launches (not mounted in any container), written by maestro-worker-runtime.cjs before a container starts; no recorded runtime fails closed to the Docker path. Gap: a Docker worker launched before this change has no launch record.
- Test record, merge turn and attempt count live in the epic state.json (as you confirmed); they are the worker's claim and never make a red suite approvable.
- Taking a new host commit into the branch is still unproven (base equals the default tip); nothing built beyond the ticket's text.

## Decisions
- One merge sequence; planTrust picks git-only | refuse+next | needs-user. No caller flag.
- New CLI: tested, merge-turn (--release), suite-failed --kind. New escalation reason host-run-change.
- Plugin patch bump to 0.16.54; 212's "never rebase in a container" rule replaced by the merge-turn exception in the skills, landing doc and note n014.

## Touches
apps/maestro/src/core: merge-trust.ts (new), epics.ts, manager-approval.ts, landing-plan.ts, plugin-entries/maestro-epic.ts. plugins/maestro: scripts maestro-task-status, maestro-epic, maestro-worker-runtime, generated libs, skills land-the-task and maestro-manager, orchestrator template, plugin.json. .claude/skills: task-queue landing.md, maestro-architecture.

## Sibling impact
Task 252 edits the manager skill, template, epics.ts, libs and version: whoever is second rebases, rebuilds and re-bumps. Task 284 must follow the landing doc's rule (no project command in an unattended merge). Needs the user's host run of refresh:runtime before parity and the commit stop.

## Questions
1. Is a launch-record-only runtime source (no state.json) acceptable, given the pre-change worker gap?
2. Ok that a Docker task in no epic refuses to merge (it cannot record a test)?
