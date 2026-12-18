# Report r029: 340-maestro-report-seeds-are-shorter-and-maestro-update-offers-to-bring-old-or-customised-report-copies-up-to-the-newest-default.md

- Task: 340-maestro-report-seeds-are-shorter-and-maestro-update-offers-to-bring-old-or-customised-report-copies-up-to-the-newest-default.md
- Written: 2026-12-18T00:26:38.239Z
- From session: token-saving-340

Outcome: 340 done and committed on task-340.
Commit: ce82264f806f5fb35eee08ce977bbaa0d9404b7e (on base 4675a48b).
Run on it: typecheck, lint, affected tests green (parity, install, report-reconcile, report-seeds-reconcile-340, pr-skill-docs-193: 197/197; earlier 320 across 11 affected files). Full verification left to the landing (the merge turn's tested run).
Acceptance: report seeds shorter (backend 2055->1870, test 4449->4041, scribe 3048->2825 chars), every field kept, verdict note verbatim, no guard denial text changed; untouched copies one or two versions old refresh silently (tested both paths); edited copies never overwritten without yes, byte-identical on no (tested); on yes the next update reads unchanged, a later default advance re-offers (tested); PRIOR_SEEDS two per agent with comment; maestro-update skill describes the offer and says the machine-wide store is not covered; libs regenerated, parity green after pnpm refresh:runtime.
Manager direction m007: baseHash legacy-safe (tested), named in references/report-reconcile.md; reconcile script listed as a runtime asset.
Merge turn notes: plugin.json is 0.16.112 (collides with 235): re-bump patch above main in the merge turn (project rule: every plugins/ change bumps plugin.json, patch). Expect to merge 235's maestro-install.js change; a conflict in generated libs/mirrors resolves with pnpm refresh:runtime + parity test.
Findings / follow-ups: (1) a comment in report-defaults.ts says the gap note stays verbatim; it was reworded (same path, shape, rule). (2) applyReportReconcile accepts a stale-customized copy whose default has not advanced; only the skill text limits the offer. (3) handoff seeds' known-versions list and a handoff reconcile offer: same approach could fit.
Post-mortem: clean session, nothing recorded (one doc loop: scribe's plugin-file revert dropped a line break and a sub-concept edit broke a bold span; both fixed in the success path).
