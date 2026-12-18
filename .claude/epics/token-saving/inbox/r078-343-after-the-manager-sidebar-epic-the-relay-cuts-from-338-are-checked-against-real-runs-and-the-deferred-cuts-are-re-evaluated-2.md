# Report r078: 343-after-the-manager-sidebar-epic-the-relay-cuts-from-338-are-checked-against-real-runs-and-the-deferred-cuts-are-re-evaluated-2.md

- Task: 343-after-the-manager-sidebar-epic-the-relay-cuts-from-338-are-checked-against-real-runs-and-the-deferred-cuts-are-re-evaluated-2.md
- Written: 2026-12-18T17:33:34.227Z
- From session: token-saving-343

Outcome: 343 done, committed at 5684e96b03059d5fec8f2614c88045e9bb40e487 on task-343 (on top of 29793435).

Part 1: .claude/maestro-tasks/notes/343-relay-evaluation.md covers all 10 of 338's relay items. Exercised: P0, 1a and 4b (on the delivered path). Partly: 4a and 1c (no rejection ran). Not exercised: #3, O1 and #2, each with the route it needs. Not provable from the records: #7 and #5. Only Docker workers under manager_approval ran after 338: no host worker, no task outside an epic, no rejection.
Part 2: .claude/maestro-tasks/notes/343-deferred-candidates.md ranks the deferred cuts, with the user's q012 choices recorded: O5 narrowed to p019 = build; 1b, O4, #6 and O2 = don't build.
Built: plan refuses a mark-task-done step; done and plan-show skip one left in an older plan; the orchestrator STEPS template says so. Tests are in orchestrator-robustness.test.ts, including one proving a FAIL or interim stop never marks a planned step done. Docs: the task-queue and maestro-architecture skills.

Run on it: before the commit, on the same tree after the host's pnpm refresh:runtime, the 7 affected test files passed (207 tests, including parity and orchestrator-template-commands), and just typecheck, just check and eslint on the script were clean. Full verification left to the landing (the merge turn's tested run).

Version rule: every change under plugins/maestro bumps plugin.json by one patch. This branch set 0.16.119 -> 0.16.120 (runtimeVersion in .claude/maestro.json too). At the merge turn, if the default branch's version moved past 0.16.119, the bump must be re-applied over it.

Findings:
- The plan-tracker change was live in this run: my plan held a mark-task-done step and done skipped it.
- Reviewer warnings (none blocking): plan-step still marks a leftover mark-task-done label done; the new tests were never shown failing without the fix; the reviewer's sandbox refuses just lint-file (scribe left that skill gap for a user decision).
- The ticket named plugin-entries/*.ts, but maestro-task-status.cjs is a hand-written plugin script, so no lib regenerate was needed.

Post-mortem: clean session, nothing recorded.
Suggested ticket changes: none. Merge hold noted: no merge until the user has reviewed 343.
