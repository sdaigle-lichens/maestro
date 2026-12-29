# 429 commit request

Commit on task-429 in /Users/samuel-d/Documents/gits/maestro-task-429, over HEAD 507d852e2cd928677788ff34c8d9261c8427a2e1 (base not moved; main is not merged in here, per the manager's answer to q001).

## Message
fix(task-status): never follow a symlink when copying session state into or out of a worktree (429)

## Files (staged by path)
Task change:
- plugins/maestro/scripts/maestro-task-status.cjs
- apps/maestro/src/core/no-follow-fs.ts, apps/maestro/src/core/plugin-entries/maestro-session.ts
- plugins/maestro/scripts/lib/maestro-session.cjs (generated)
- plugins/maestro/.claude-plugin/plugin.json (0.16.180 patch bump; 430 uses the same version, to be settled in the merge turn)
- apps/maestro/test/core/worktree-state-links-429.test.ts (new, 21 tests)
- .claude/skills/guard-design/SKILL.md, .claude/skills/guard-design/sub-concepts/unsandboxed-writes.md, .claude/skills/task-queue/SKILL.md, .claude/skills/task-queue/sub-concepts/task-claims.md, scribe-output/guard-design.ast.json, scribe-output/task-queue.ast.json (docs: the rule and five accepted limits). Skill files: a change to skills, so it needs the user's answer.
Host runtime refresh (pnpm --dir <WT> refresh:runtime, run by the user):
- .claude/scripts/maestro-task-status.cjs, .claude/scripts/lib/maestro-session.cjs (mirrors)
- .claude/agent-forks.json, .claude/maestro.json (only pluginVersion/runtimeVersion 0.16.179 -> 0.16.180)

## Checks on this tree (uncommitted, over 507d852e)
- After the refresh: parity, avatar-parity, hook-registration-parity, worktree-merge, worktree-isolation, worktree-state-links-429: 6 files, 195/195 pass.
- Earlier on the same code: typecheck, just check and just lint pass. 189 affected files: 5416 pass; the only 3 failures were the out-of-date mirrors, fixed by the refresh.
- Sandbox-skipped tests on the host, against this worktree (user's run): 6 files, 144 passed, 3 skipped.
- Full verification left to the landing (the tested run in the merge turn).
- Reviews: cold review FAIL in round 1, fixed; SUCCESS in round 2. Reviewer: SUCCESS. Manager review: on-track.
- Copy-back commands: merge, docker-merge (through merge's code), mark-merged.
