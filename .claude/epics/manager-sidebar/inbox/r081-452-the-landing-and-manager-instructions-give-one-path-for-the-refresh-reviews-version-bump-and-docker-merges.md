# Report r081: 452-the-landing-and-manager-instructions-give-one-path-for-the-refresh-reviews-version-bump-and-docker-merges.md

- Task: 452-the-landing-and-manager-instructions-give-one-path-for-the-refresh-reviews-version-bump-and-docker-merges.md
- Written: 2026-12-31T01:32:49.183Z
- From session: manager-sidebar-452

Outcome: done
Task: 452-the-landing-and-manager-instructions-give-one-path-for-the-refresh-reviews-version-bump-and-docker-merges.md
Commit: 8e88bd7990d701c285b225875bff3f4ea291bed2 (task-452, on base 530324228c0b011551f0237b146123964f5d41d9); commit approval recorded at 530324228c0b011551f0237b146123964f5d41d9 (r080, user's answer).
Ran on this tree:
- just typecheck: green
- just affected-tests: 7626 passed, 0 failed, 13 skipped
- just lint, just check: ok
- parity.test.ts: 44/44 after 2 host refreshes
- full verification left to the landing (tested run in the merge turn)

Steps:
- @backend: 3 rounds
- manager review: on-track (m022)
- cold review: FAIL, then SUCCESS (host version commit moved before advance-branch)
- @test: SUCCESS; added the merge-turn order and CONTAINER_REQUEST wording tests
- @reviewer: FAIL (merging.md steps 2 and 4), then SUCCESS
- @scribe: no edits

Approvals, checks and user-only stops, before -> after (none lost):
- land-the-task step 0 (manager_approval, outside merge turn): approval-check, then request -> approval-request directly.
- Version-only commit in merge turn: unnamed -> affected tests on the merge commit + new approval-request --stop commit; host worker: the user's, escalated. Gate unchanged; test 410 shows the turn's approval refuses it and a new one accepts it.
- Merge-turn commit approval: check first, unchanged; host escalation now in the pinned approval-escalate --reason user-approval form.
- host-run-change, approvals.md "Judging a stop": pinned approval-escalate form.
- Human review after an approval stop (container): the worker's pane -> the manager session when approvals_in_manager/manager_approval was recorded. Permission prompts stay in the worker's tab.
- refresh:runtime (a host-only ! line): before the commit stop, through the manager under manager approval, else the user -> once the plugin changes are complete, before the review, again only after a plugin-file fix or a generated-file conflict in the merge turn. Three cases for who to ask; the command names the worker's own worktree.
- Docker merge: excluded merge + a ! line for the user -> the merge turn, then Merge request:, then the merge-plan docker-merge step. Fallbacks the commands print stay. A Docker task outside an epic is told to link to one first.
- Unchanged: the single merge approval, and the verify check (its text no longer names verify_command).
- REPORT_ONCE: host workers too.

Findings and doubts:
- land-the-task SKILL.md is at 11,998 of 12,000 characters.
- to-maestro-tasks SKILL.md was edited outside the listed surfaces (bump rule).
- No split of worker-runtime.ts (3,212 lines) or maestro-task-status.cjs (5,514 lines): text-only changes.
- Wording with no test: the three-case refresh, DOCKER_RUNTIME_LINE, the launch-failed row, the size caps, the acknowledgement wording.

Post-mortem: p042 (the version-step rule drifted across texts; 2 loop-backs), p043 (free-text HANDOFF label), p044 (the cold reviewer's affected-tests refused).
Plugin: 0.16.191; libs and mirrors rebuilt. A second host refresh is needed only if the merge turn conflicts in generated plugin files.
