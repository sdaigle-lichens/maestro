# Question q072: 394-a-herdr-restart-brings-the-manager-back-with-its-channel-flag.md

- Task: 394-a-herdr-restart-brings-the-manager-back-with-its-channel-flag.md
- Question file: .claude/maestro-tasks/notes/394-question-refresh-runtime.md
- Written: 2026-12-22T20:10:05.657Z
- From session: token-saving-394

# 394: host step needed before @reviewer: pnpm refresh:runtime in the task worktree

**State:** row G is built (uncommitted, in the worktree). @test round 2 is green with one exception: 255 of 257 affected tests pass, the type check and lint pass, and the 394 test file passes 19 of 19.

**The 2 reds** are exactly the parity.test.ts mirror checks:
- `plugin-lib project mirror parity (066)`
- `hand-written plugin script mirror parity (087)`

The worktree's .claude/scripts mirrors don't yet hold the rebuilt lib/maestro-epic.cjs and maestro-session-name.js. The fix is `pnpm refresh:runtime`, which a containerized worker must never run.

**Why ask now:** a known failing test blocks the reviewer step, so I'm holding @reviewer until the mirrors are refreshed.

**Ask:** please have the user run this on the HOST. It targets the task worktree, not the main checkout:

    ! cd /Users/samueldaigle/Documents/gits/maestro-task-394 && pnpm refresh:runtime

Once it has run, I re-run parity here and continue to @reviewer.

**If unanswered:** I keep holding @reviewer.

**Also known:**
- No new permission, setting or hook event is needed. It uses the existing SessionStart and UserPromptSubmit registrations, so the plugin.json bump is a patch, by whoever merges.
- The user's live herdr check is still not done. Its steps are in notes/394-herdr-restart-channel-flag.md.
