Merge request: task 450, branch task-450 into main

**Commit:** acb8d912ae3e2163427da1aa833e92dc77975cee. That is the task commit f97979b5 plus the merge of the handed main commit 9ca4363f, which brought in only `.claude/epics/manager-sidebar/state.json`.

**Full verification green on it:** `tested --base 9ca4363f` ran `pnpm verify`, which exited 0 (VERIFY PASSED, recorded GREEN). There were no SANDBOX SKIPS. Log: /Users/samuel-d/Documents/gits/maestro/.claude/logs/verify-20261230T230131.log

**What it changes:** a permission prompt below a numbered list now shows Allow and Deny on the manager page. The fix is in `apps/maestro/src/core/manager-menu.ts`, with 102 new tests and updated docs.

**Needs your own answer:** the branch changes skill files, which the host runs:
- .claude/skills/guard-design/SKILL.md
- .claude/skills/workers-and-landing/sub-concepts/manager-page.md
- apps/maestro/.claude/skills/managers-rail/SKILL.md

**Merge plan:** MERGE-PLAN READY, BEHIND 0, merges clean. The merge step is blocked in the sandbox, so it runs on the host as one line:
`node /home/worker/.claude/plugins/cache/maestro/maestro/0.16.186/scripts/maestro-task-status.cjs --project /Users/samuel-d/Documents/gits/maestro docker-merge 450-the-manager-page-shows-allow-and-deny-when-a-permission-prompt-is-open-whatever-herdr-calls-the-status.md`
The host-side command is `node .claude/scripts/maestro-task-status.cjs excluded docker-merge '450-the-manager-page-shows-allow-and-deny-when-a-permission-prompt-is-open-whatever-herdr-calls-the-status.md'`, run in the main checkout; it prints the exact `!` line.

**No version bump:** the plugin libs are unchanged.

**Hand check after the merge:** in a manager, open a real permission prompt below a numbered question, then Allow it and Deny it from the app.
