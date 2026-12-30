# Report r412: 446-managers-compact-at-140k-and-watch-their-inbox-again-after-a-restart.md

- Task: 446-managers-compact-at-140k-and-watch-their-inbox-again-after-a-restart.md
- Written: 2026-12-30T16:58:37.428Z
- From session: token-saving-446

Full suite RED in merge turn: 446-managers-compact-at-140k-and-watch-their-inbox-again-after-a-restart.md
Commit: c7e5250f76a6607304a1e6d0f9662b44c4d36252 (task-446 a0661574 merged with handed base bf54770d77c95d0c236214ed99aa27371a5ec244; conflicts resolved: .claude/skills/workers-and-landing/SKILL.md last-update stamp took default's 318c16c3, scribe-output/workers-and-landing.ast.json took default's copy, since code-graph is not installed in the container so it could not be regenerated).
Ran: node .claude/scripts/maestro-task-status.cjs tested 446-managers-compact-at-140k-and-watch-their-inbox-again-after-a-restart.md --base bf54770d... (pnpm verify): 1 failed, 13160 passed, 13 expected fail, 22 skipped (569 files). Recorded RED. Log: /Users/samuel-d/Documents/gits/maestro/.claude/logs/verify-20261230T165822.log
Failure: test/core/open-closed-managers-245.test.ts > open-manager (245) > resumes by the recorded session id when the manager is not live (line 359). Expected "claude --resume 'sess-aaa-111'", received "claude --resume 'sess-aaa-111' --autocompact 140k".
Cause: this task's change (the intended --autocompact 140k on the manager resume command). The test still expects the old command, and affected-tests did not select it. Classification: the worker's change broke a test.
Proposed fix (one attempt): update that expectation to include --autocompact 140k via MANAGER_AUTOCOMPACT. This updates a test for intended behaviour; it doesn't weaken it. Then rerun tested on the new commit.
Not merged; nothing approved. Waiting for your routing.
