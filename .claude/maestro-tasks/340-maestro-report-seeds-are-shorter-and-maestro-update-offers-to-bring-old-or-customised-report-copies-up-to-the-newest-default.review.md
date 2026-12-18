# Manager review — 340 (round 1)

## Goal
Shorter backend/test/scribe report seeds; /maestro-update offers to reconcile stale-customized report copies with the newest default (write only on yes); PRIOR_SEEDS for reports trimmed to two per agent.

## Deviations
- None from the ticket's scope. Open design choice resolved: hybrid. A new CLI (maestro-report-reconcile.cjs: `list` / `apply --agent --file --expect-hash`) owns state and tracking; the maestro-update skill guides the model's prose merge and the yes/no. Rejected: installer auto-merge (prose merge not mechanical, base text often gone, writes without a yes); skill-only merge hand-editing maestro.json hashes (untestable).
- Added beyond the literal ticket, to keep the "on yes" criterion safe: a reconciled copy records `syncedFrom.baseHash`; when the default later advances it reads stale-customized again (offer repeats) instead of being silently refreshed over the project's edits.

## Decisions
- The offer does NOT cover edited rows in the machine-wide report defaults store (user-owned, edited in the app's /templates); the skill text says so.
- Seed sizes (chars): backend 2055→1870, test 4449→4041, scribe 3048→2825. Verdict hand-off note unchanged verbatim; no guard denial text touched.
- PRIOR_SEEDS: two most recent earlier bodies per agent, comment explains why.
- Plugin version patch bump to 0.16.112 (new script, no new skill/agent/command/hook event).
- Handoff seeds' known-versions list: out of scope, named as follow-up.

## Touches
apps/maestro/src/core: report-defaults.ts, report-sync.ts, sync-decision.ts, types.ts, new report-reconcile.ts, new plugin-entries/maestro-report-reconcile.ts; apps/maestro/scripts/build-plugin-libs.mjs; plugins/maestro: scripts/maestro-install.js, new scripts/maestro-report-reconcile.cjs, regenerated scripts/lib (agent-sync, report-defaults, new report-reconcile), skills/maestro-update/SKILL.md + new references/report-reconcile.md, plugin.json. Tests: report-defaults, sync-decision, test-known-gaps, new report-reconcile, helpers/run-script.

## Sibling impact
- 338 runs after this and touches the same seed code: it inherits the shorter bodies and the two-prior cap.
- maestro-update SKILL.md shared with 334 (merged): step numbering kept unchanged (other docs reference steps 5 and 8).
- .claude/scripts mirrors need `pnpm refresh:runtime` (user) before the parity test passes.

## Questions
- Is the extra `syncedFrom.baseHash` field (maestro.json reports slice) acceptable for the epic, or should reconciled copies stay plain-tracked?

## Verified
Uncommitted working tree on task-340; typecheck, lint and the affected tests (407) pass; parity fails only on stale .claude/scripts mirrors pending pnpm refresh:runtime. Full verification left to the landing.


## Proposed commit (commit stop)

Branch task-340, on base 4675a48b. Stages every path in `git status` (task files only: source, tests, regenerated libs, the .claude/scripts mirrors and .claude/maestro.json runtimeVersion from the user's pnpm refresh:runtime, developer skills, scribe-output graph).

Needs the user (not the manager alone): it changes .claude/skills/**, .claude/scripts/** and .claude/maestro.json, and the reports slice of maestro.json gains the optional `syncedFrom.baseHash` field (manager note m007-1: the shape change goes to the user at this stop).

Verified: affected tests green after the refresh (parity, install, report-reconcile, report-seeds-reconcile-340, pr-skill-docs-193: 197/197; earlier 320 across 11 affected files), typecheck and lint clean. Full verification left to the landing (the merge turn's `tested` run).

```
feat(maestro): shorter report seeds and a /maestro-update reconcile offer for edited report copies (340)

- Shorten the backend, test and scribe report seeds (2055->1870, 4449->4041,
  3048->2825 chars); every field and instruction kept, verdict note verbatim.
- Add maestro-report-reconcile.cjs (list / apply --expect-hash), a listed
  runtime asset; /maestro-update offers it per stale-customized copy and writes
  only on yes. The machine-wide defaults store is not covered.
- Record syncedFrom.baseHash on a reconciled copy so a later default advance
  re-offers it instead of silently refreshing; maestro.json without it reads
  as before (app path and maestro-install.js).
- Keep two prior report seeds per agent; older copies go through the offer.
- Regenerate plugin libs and .claude/scripts mirrors; plugin 0.16.112 (re-bumped
  above main in the merge turn); developer docs updated.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```
