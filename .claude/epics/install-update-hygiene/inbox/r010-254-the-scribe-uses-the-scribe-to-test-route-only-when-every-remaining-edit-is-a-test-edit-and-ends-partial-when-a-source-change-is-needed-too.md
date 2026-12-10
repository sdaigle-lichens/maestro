# Report r010: 254-the-scribe-uses-the-scribe-to-test-route-only-when-every-remaining-edit-is-a-test-edit-and-ends-partial-when-a-source-change-is-needed-too.md

- Task: 254-the-scribe-uses-the-scribe-to-test-route-only-when-every-remaining-edit-is-a-test-edit-and-ends-partial-when-a-source-change-is-needed-too.md
- Written: 2026-12-10T15:46:09.126Z

Closed without work in the user's ticket review (2026-12-10), not by a worker. Folded into task 239 (containerized-workers): its plain HANDOFF: partial for the mixed source-plus-test case contradicted 239's new scribe-to-builder route 'PARTIAL: a code change or published plugin doc the scribe may not make'. 239 now owns the scribe's ending note (test-only -> scribe-to-test, other change -> 239's PARTIAL label, plain partial only where that edge is missing) and the 'once per task' wording, with prior seeds kept. No merge or cleanup is needed here.
