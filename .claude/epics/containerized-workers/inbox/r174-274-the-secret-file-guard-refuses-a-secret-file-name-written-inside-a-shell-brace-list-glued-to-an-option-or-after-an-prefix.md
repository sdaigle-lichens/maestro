# Report r174: 274-the-secret-file-guard-refuses-a-secret-file-name-written-inside-a-shell-brace-list-glued-to-an-option-or-after-an-prefix.md

- Task: 274-the-secret-file-guard-refuses-a-secret-file-name-written-inside-a-shell-brace-list-glued-to-an-option-or-after-an-prefix.md
- Written: 2026-12-10T15:19:38.796Z

Outcome: task 274 done and committed on task-274 as cf33a403 (rebased on main dae65116; main has since moved to 237f4e48, docs-only).

The secret-file guard now refuses a secret name as a brace-list item, glued to a short option (dash + [A-Za-z0-9_]+ then the name) and directly after @. 75 tests in secret-guard-274.test.ts; 233 and 240 suites unchanged. hooks.md known-gaps paragraph removed; plugin 0.16.46 (patch).

Verified: full just verify exit 0 on this code (after the user's refresh:runtime), parity 44/44. Commit verified: tree identical to the verified working tree.

Findings: reviewer FAIL once (digit/underscore-glued option), fixed and re-reviewed SUCCESS. Accepted gap: a name preceded by a non-boundary character before the dash is not matched. Host semantics: the guard only acts when MAESTRO_WORKER_RUNTIME=docker (by design); host tests assert it stands down.
Post-mortem notes: the test agent put a payload in the wrong channel slot and stopped before just verify once; both were corrected by the orchestrator.
Ticket suggestion: none. Plugin version overlaps 273 (0.16.44); whoever merges second rebases and bumps.
