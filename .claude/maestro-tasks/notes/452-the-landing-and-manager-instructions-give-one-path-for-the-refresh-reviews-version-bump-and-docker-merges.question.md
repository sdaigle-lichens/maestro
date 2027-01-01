# 452: second host refresh needed

Blocked: parity.test.ts 066 and 087 fail. The cold-review fix (round 2) rebuilt 3 plugin libs and changed merge-turn-gate.ts and land-the-task/references/host-merge-turn.md, so the .claude/scripts mirrors (maestro-epic.cjs and others) are out of date. That is the "a later fix changes plugin files" case from your m022 note.
Ask: have the user run on the host, once: `pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-452 refresh:runtime`
Meanwhile: the cold re-review runs now; it doesn't depend on the refresh. After your reply I rerun parity.test.ts before the @test step.
Other results: just typecheck green; just affected-tests 7622 passed, 2 failed (the parity tests above), 13 skipped; full verification left to the landing.
If unanswered: I wait before @test.
