# Report r212: 379-the-epics-cli-pane-id-test-no-longer-fails-when-the-random-temp-folder-name-contains-w2.md

- Task: 379-the-epics-cli-pane-id-test-no-longer-fails-when-the-random-temp-folder-name-contains-w2.md
- Written: 2026-12-19T18:57:51.893Z
- From session: token-saving-379

Outcome: 379 done (test-only). Narrowed two flaky assertions: epics-cli.test.ts now reads show's workers: line via workerNames() and expects exactly ["w1"]; verify-runs.test.ts reads the valid-runs column via validRunCount() and expects "2". Added pure tests for both matchers (w2 in a temp path; a "3 MB" RAM cell). Scribe added an assertion convention to apps/maestro/.claude/skills/test-maestro/SKILL.md.
Commit: none yet (uncommitted in the task-379 worktree; land-the-task commits with approval).
Run: vitest on the two files: 122 passed, 1 skipped; forced TMPDIR containing w2: pane-id case passed; typecheck exit 0; prettier and eslint clean on both files.
full verification left to the landing.
Findings: no product or plugin change, so no plugin.json bump. Post-mortem: clean session, none.
Suggested ticket changes: none.
