# Report r346: 410-giving-a-docker-worker-the-merge-turn-also-records-its-commit-approval-so-it-asks-for-none-before-bringing-in-main.md

- Task: 410-giving-a-docker-worker-the-merge-turn-also-records-its-commit-approval-so-it-asks-for-none-before-bringing-in-main.md
- Written: 2026-12-27T01:53:02.619Z
- From session: token-saving-410

Task 410 done (Backend workflow): approve --merge-turn <task> --base <sha> gives a Docker worker the merge turn and writes the commit approval record for the task branch tip only when every condition holds (Docker worker on a manager-judged route, the caller is the recorded manager, the last commit-stop record is an approval at the tip or its single direct child, no rejection, pending escalation or replaced user answer, every fact readable). Otherwise the turn is still given, nothing is written, and the output names today's approval request. The landing gate is unchanged. Plain merge-turn never writes. A worker container is refused. Docker order in every text: approval check first, request only if it fails, then merge, tested, merge approval. Plugin 0.16.162 -> 0.16.163, libs rebuilt.

Commit: none yet. The work is uncommitted on task-410, and land-the-task commits it.
Checks on the working tree: typecheck exit 0; merge-turn-handover-410 + merge-turn-297 58/58 passed; 48 approval-related files 1418 passed, 3 skipped; prettier clean; lint-file exit 0. The parity test is red until the user runs ! pnpm refresh:runtime on the host. Full verification left to the landing.

Findings: round-2 defect stale-newest-record-read fixed (user answers kept per commit in <stop>.user-answers/<commit>.json, failing closed). The test file apps/maestro/test/core/merge-turn-handover-410.test.ts was saved by hand by the user (q079-q081): no agent could write it through a REPL. @test later added one test with Edit (q083).
Follow-ups (not in this task, q083): approveStop refused after a user answer then a later record for another commit; escalateStop refusing another reason at a user-rejected commit; one commit kept under both a short and a full hash. @scribe: code-graph extract refused (container has code-graph 0.3.75, ast.json written by 0.3.78), so the workers-and-landing stamp is still due. Undecided rule: guard-design testing rule 2 (fixtures from pieces) vs the landing gate reading REPL text.
Post-mortem items: p146, p147, p148, p149, p150.
Live check from a real manager session: run node .claude/scripts/maestro-task-status.cjs excluded approve --merge-turn <task> --base <sha>, then run the printed line alone. Expect "commit approval recorded for <task> at its branch tip <tip>". Then, in the worker, approval-check --task "<task>" --stop "commit" --commit <tip> should print APPROVED.
