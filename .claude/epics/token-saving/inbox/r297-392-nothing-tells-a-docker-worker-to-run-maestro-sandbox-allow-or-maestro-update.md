# Report r297: 392-nothing-tells-a-docker-worker-to-run-maestro-sandbox-allow-or-maestro-update.md

- Task: 392-nothing-tells-a-docker-worker-to-run-maestro-sandbox-allow-or-maestro-update.md
- Written: 2026-12-22T15:44:12.071Z
- From session: token-saving-392

# 392 done report

Outcome: done. The commit stop was approved on 17fef735caf85fdc639e802a6e36c36a6ce5cf6b (task-392), the pushed WIP commit, kept as is with no new commit. Nothing to fix after the test run.

Commit: 17fef735caf85fdc639e802a6e36c36a6ce5cf6b
Run on it: `pnpm exec vitest run` over 60 affected test files (parity.test.ts, container-advice-392, container-hooks-392, the approval-guard, human-review-gate, sandbox-allow, team-meeting, install and step0-related tests). 60 files passed: 1975 tests passed, 13 expected fail, 2 skipped. `pnpm --filter maestro typecheck`: clean.
Full verification left to the landing.

Findings:
- p094 source: maestro-step0.js update branch, printing INSTRUCTIONS.update from maestro-check-runtime.cjs. p083 source: the maestro-sandbox-allow.cjs dry-run applyCommand, relayed by the maestro-update skill step 1.
- Seen live this session: the readiness hook still sent this Docker worker to /maestro-update (project runtime 0.16.147, plugin 0.16.149). Containers run the main checkout's .claude/scripts/maestro-step0.cjs, so the fix reaches them only after the merge and a host `pnpm refresh:runtime`.
- The two guarded-files.txt lines stay (user decision, via the manager).

Left to the merge: the plugins/maestro/.claude-plugin/plugin.json patch bump, `pnpm refresh:runtime` on the host, the full verification. Main (391, 393 merged) is not merged in; I'm waiting for the merge turn.

Post-mortem: none recorded. The work resumed cleanly from the manager direction.
Suggested ticket changes: none.
