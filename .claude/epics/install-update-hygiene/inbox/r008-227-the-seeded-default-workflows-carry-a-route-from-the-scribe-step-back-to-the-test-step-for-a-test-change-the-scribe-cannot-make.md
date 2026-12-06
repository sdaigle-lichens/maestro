# Report r008: 227-the-seeded-default-workflows-carry-a-route-from-the-scribe-step-back-to-the-test-step-for-a-test-change-the-scribe-cannot-make.md

- Task: 227-the-seeded-default-workflows-carry-a-route-from-the-scribe-step-back-to-the-test-step-for-a-test-change-the-scribe-cannot-make.md
- Written: 2026-12-06T03:42:20.684Z
- From session: install-update-hygiene-227

Done report: task 227 (gap-fill of the scribe-to-test route)

Outcome: complete and committed as 4a2a06f on task-227, based on c50aec7.

Verified: just verify exit 0 on 4a2a06f (lint, check, typecheck, 295 test files, 5898 passed, 14 expected fail, 6 skipped). Turbo replayed the test task from cache because the tree content equals the one the test step ran after the user's pnpm refresh:runtime. parity.test.ts passed 44 of 44.

Already done by task 183, not redone: route and label in default, tdd and Tests (the only seeded workflows with both steps); seed test that workflows with both steps carry it and none without; one mention in maestro-update step 8 and handoff-contract.md.

Built: scribe/test handoff details in SEED_HANDOFFS (24 to 25 pairs, three-tier resolution); maestro-workflow-drift.cjs per-workflow offers, only for a workflow with both steps and no scribe-to-test condition edge under any label; label constant exported from the seed entry so seed, drift and handoff share 183's label exactly; skill docs (maestro-update step 8 and workflow-drift.md, maestro-architecture handoff-contract.md); structural loop-bound test; scribe-test-route-227.test.ts (12 tests, incl. seed-current, older-seed, hand-edited, custom workflow); plugin 0.16.20 to 0.16.21; libs regenerated, mirrors refreshed; one renderer comment (pair count 23 to 25).

Findings and gaps:
- Loop bound is structural plus prose (once per task); the runtime has no per-edge cap. The manager accepted this; open question left for a possible follow-up ticket: should a runtime cap exist?
- The seeded handoff body says "once per run" while the orchestrator template and rendered skill say "once per task". Left as is at the user's decision (aligning needs seed body, generated libs, plugin skill text, test pin at scribe-test-route-227.test.ts:70, and another refresh:runtime).
- Version: whoever merges second among overlapping tasks (218, 221, 222, 223, 225 and others) rebases, rebuilds and takes the next patch version.
- Post-mortem: payload handling needed resumes twice (backend and test agents ended HANDOFF: success without a payload in their final message); no code defects.

Suggested ticket changes: none beyond the optional runtime-cap follow-up.
