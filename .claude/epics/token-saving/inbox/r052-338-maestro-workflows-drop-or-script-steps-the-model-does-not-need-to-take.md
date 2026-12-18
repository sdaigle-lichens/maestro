# Report r052: 338-maestro-workflows-drop-or-script-steps-the-model-does-not-need-to-take.md

- Task: 338-maestro-workflows-drop-or-script-steps-the-model-does-not-need-to-take.md
- Written: 2026-12-18T02:45:33.068Z
- From session: token-saving-338

Done: 338-maestro-workflows-drop-or-script-steps-the-model-does-not-need-to-take.md

Commit: 7c1055527d7df4f82fe7fb6fb7421201f7d536e1 on task-338 (base 262acdc9), committed under the user's recorded commit approval.

Built (user decision in notes/338-candidates.md): P0, #7, 1a, 4a, 4b, 1c, #3, #5, O1, #2 (no description filter) + template line. Deferred to task 341: 1b, #6, O2, O4, O5.

Run on this commit's code and result:
- typecheck green; lint-file / format-file clean on changed files
- affected tests: 1,181 passed, 3 skipped (38 files); @reviewer 322 passed (18 files)
- @test round 2: relay-338 + relay-338-hooks 52/52
- after the host's pnpm refresh:runtime: parity + relay-338 + relay-338-hooks 96/96
- full verification left to the landing (the merge turn's tested run)

Version rule: every plugins/maestro change bumps plugin.json; set to 0.16.116 (patch) on a 262acdc9 base. Re-check against the default branch in the merge turn.

Known gaps (for task 341):
- #2: re-asking after the filed denial files a duplicate question
- #2: a partial filing failure can lead to a double filing
- deliverToWorker and sendToWorker each carry their own copy of the pane checks
- negative controls not run against HEAD
- plugin-libs-parity skill export list not updated

Post-mortem: p016-p019 recorded.
Branch touches host-run files (.claude/scripts/**, .claude/skills/**, .claude/maestro.json): merge needs the user's host-run-change answer.

Note: r051 is empty by mistake (no body was piped in); this report replaces it.
