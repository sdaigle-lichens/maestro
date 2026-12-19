# Report r207: 373-each-orchestrator-stop-prints-its-full-instructions-when-first-reached-instead-of-loading-them-with-every-run.md

- Task: 373-each-orchestrator-stop-prints-its-full-instructions-when-first-reached-instead-of-loading-them-with-every-run.md
- Written: 2026-12-19T18:40:42.126Z
- From session: token-saving-373

Outcome: task 373 done and committed on task-373 at ab1587fb7379afc551f79fe706b66b88dd734ae5 (base 651b0bf1). Workflow Backend + cold review: @backend -> manager review m032 on-track -> @reviewer-cold -> @test -> @reviewer (FAIL round 1, fixed) -> @reviewer -> @scribe.

What changed: orchestrator stop bodies (manager review, human review, approval check + approvals_in_manager + manager_approval, questions-to-manager, blocked, handoff-issues per-issue) now print from `node .claude/scripts/maestro-task-status.cjs stop <manager-review|human-review|approval|handoff-issues|blocked|question> [--full]`; template keeps triggers, first commands (incl. host `excluded approval-check`, alone in its call) and hard rules; STOP:/ASK: lines and approval-request/-check output repeat the command. Variants chosen from the worker's recorded launch settings. Full body once per run (keyed by active task via plan.stops_task), then a one-line reminder. Command and stop names stable for 374/375.

Figures: template 45,534 -> 32,005 B (rendered 46,166 -> 32,637 B). Typical run in this repo (manager review, 1 human review, commit + merge approval checks, both modes on): ~11.5k -> ~11.0k tokens; per-turn context before stops reached ~3.4k tokens lighter. No new `!` line, so no allowed-tools entry.

Verified on the tree committed as ab1587fb: after the host ran `pnpm --dir <WT> refresh:runtime`, parity.test.ts + 13 affected test files 280/280 pass; typecheck pass. Full verification left to the landing (merge turn `tested`).

Landing notes: plugin.json is 0.16.135 on the branch; main is at 0.16.136, so at the merge turn the bump becomes 0.16.137 (patch rule), then refresh:runtime + parity again. The change touches host-run files (.claude/scripts/**, .claude/skills/**, .claude/maestro.json runtimeVersion stamp), so the merge needs the user's recorded answer.

Findings / carried test gaps (non-blocking): no test pins the STOP:/ASK: lines naming the stop command, the approval-request FALLBACK/'saved' last lines, or approval-check APPROVED output. Pre-existing (348): set-session-workflow keeps plan step progress across a new --task with the same workflow. maestro-task-status.cjs (~4,800 lines) not split; only a small dispatcher added (accepted by manager).

Post-mortem items recorded: p056 (design brief left 'run' undefined -> reviewer FAIL loop), p057 (@test pinned a suspected defect as current behaviour), p058 (review-fix loop-back skipped the test step).

Suggested ticket changes: none.
