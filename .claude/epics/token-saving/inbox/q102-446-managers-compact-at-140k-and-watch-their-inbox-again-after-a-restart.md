# Question q102: 446-managers-compact-at-140k-and-watch-their-inbox-again-after-a-restart.md

- Task: 446-managers-compact-at-140k-and-watch-their-inbox-again-after-a-restart.md
- Question file: .claude/maestro-tasks/notes/446-managers-compact-at-140k-and-watch-their-inbox-again-after-a-restart.question.md
- Written: 2026-12-30T16:35:29.920Z
- From session: token-saving-446

# 446: host run of pnpm refresh:runtime needed (affected tests red on stale mirror)

Blocked: the cold re-review (and every later review step). `just affected-tests` on the round-2 fix shows 2803 passed and 2 failed. The failures are parity.test.ts mirror checks 066 and 087: `.claude/scripts/lib/maestro-epic.cjs` is stale compared with the rebuilt `plugins/maestro/scripts/lib/maestro-epic.cjs`. The code itself is green on typecheck.
Cause: only `pnpm refresh:runtime` refreshes the mirror. The worker rule bars running it in the container. An earlier in-container attempt by @backend also failed (EBUSY renaming .claude/settings.local.json).
Options:
1. Host runs `! cd /Users/samuel-d/Documents/gits/maestro-task-446 && pnpm refresh:runtime`. The worker then re-runs `just affected-tests` and continues to the cold re-review. (My pick.)
2. Proceed to the cold re-review and @test now, recording the 2 parity failures as a known mirror staleness for the host refresh at the landing (land-the-task step 5).
If unanswered: I keep waiting and start no review step on a red run.
