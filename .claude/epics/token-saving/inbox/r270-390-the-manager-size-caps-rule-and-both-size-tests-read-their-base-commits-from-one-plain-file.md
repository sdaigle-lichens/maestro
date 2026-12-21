# Report r270: 390-the-manager-size-caps-rule-and-both-size-tests-read-their-base-commits-from-one-plain-file.md

- Task: 390-the-manager-size-caps-rule-and-both-size-tests-read-their-base-commits-from-one-plain-file.md
- Written: 2026-12-21T18:44:24.989Z
- From session: token-saving-390

Outcome: done. Task 390, commit 54070a945b32269249fec6e16f7806f4f682b531 on task-390 (approved commit stop, record on 2f4a5ddf).

Changes: new apps/maestro/test/core/maestro-manager-size-bases.json (characters da2075b5fa1d1916b2d92cc929758c7602153b44, words 8bd30a42, values unchanged); launch-failed-355 and containerized-merge-wording-189 read their base from it; .claude/rules/maestro-manager-size-caps.md headroom command reads the JSON (no regex) and its table names the file; .claude/skills/updating-maestro/SKILL.md size-caps section updated (stamp 2.34 -> 2.35) plus its scribe-output/updating-maestro.ast.json. No plugin change, no version bump.

Run on it: pnpm --filter maestro typecheck clean; vitest the two named size tests: 2 passed | 17 skipped; rule headroom command prints chars headroom 13091 / words headroom 2211, identical to the old command. Reviewer verdict SUCCESS.
full verification left to the landing (tested run in the merge turn).

Findings:
- The words test's title still contains the literal "8bd30a42" ("wc -w of 8bd30a42") — a second copy of the base value in a test name; non-blocking, a possible one-line follow-up.
- Merge step 6: this branch changes .claude/rules/** and .claude/skills/** (host-run paths), so its merge needs the user's recorded answer (approval-escalate --reason host-run-change).
- git commit printed "Unable to create .../.git/packed-refs.lock: Read-only file system" but exited 0 and the branch points at 54070a94.

Post-mortem (post-mortem-add was refused: post-mortem.json out of date in this container; please record on the host):
- The worktree step was blocked by a leftover empty read-only /home/superadmin/gits/maestro/.git/config.lock (sandbox placeholder); waited on q050 until the user removed it. Evidence: "maestro-task-status worktree: stopped before any git step: .git/config.lock is a leftover empty, read-only file". Topic: sandbox placeholder lock file. Priority: normal.
- /maestro-update could not proceed past its allow-list step in the container (already p083); the installer and orchestrator render were not run.

Suggested ticket changes: none.
