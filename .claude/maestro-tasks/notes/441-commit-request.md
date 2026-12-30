# 441 commit request

Task: 441-the-manager-page-shows-the-messages-you-sent-while-the-manager-was-working.md (epic manager-sidebar), branch task-441, worktree /Users/samuel-d/Documents/gits/maestro-task-441, base 6783e9669f4891be9a1c8270b195aa0ea52aa695 (HEAD before commit).

## Message
feat(manager-page): show messages absorbed mid-turn as user rows (task 441)

## Files (staged by path)
- apps/maestro/src/core/manager-absorbed.ts (new, guarded)
- apps/maestro/src/core/manager-page.ts (guarded), agent-sdk.ts, index.ts
- apps/maestro/src/main/managers-rail.ts
- apps/maestro/src/renderer/src/utils/manager-page.ts, routes/manager.$key.tsx (comments only)
- apps/maestro/test/core/manager-absorbed-441.test.ts, apps/maestro/test/renderer/manager-page-441.test.ts (new)
- .claude/skills/guard-design/guarded-files.txt (adds manager-absorbed.ts)
- apps/maestro/.claude/skills/managers-rail/SKILL.md (docs)
Skill files change: per the approval rules, the user's answer is needed for this.

## Steps and results
@backend, @frontend, manager review m013 on-track, @reviewer--cold-review, @test, @reviewer and @scribe all returned HANDOFF: success.
Verified on base + uncommitted tree: just typecheck passed; just affected-tests 993 passed, 0 failed, 5 skipped (30 files); just lint and just check passed.
Full verification left to the landing (the tested run in the merge turn).

## Known gaps
- main/managers-rail.ts wiring is untested (it imports Electron).
- Load time is the builder's measurement, not re-measured: 82 MB / 60k entries, about 185 ms before, about 305 ms cold after, about 185 ms cached.
- notifyAbsorbed checks only projectRoot, while the page tries the pane's cwd first (reviewer: probably the same file).
- agent-sdk.ts is 2280 lines and grew; the file-size rule recommends a split. Follow-up.
- No plugin lib affected, so no plugin.json bump.
