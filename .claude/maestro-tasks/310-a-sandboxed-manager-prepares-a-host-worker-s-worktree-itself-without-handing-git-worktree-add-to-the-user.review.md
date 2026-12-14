# 310 — manager review (round 1, direction brief)

## Goal
Let a sandboxed epic manager run a host worker's prepare step (`worker-worktree`) itself by excluding exactly `node .claude/scripts/maestro-task-status.cjs worker-worktree *` from the sandbox, and make that now-unsandboxed command safe on a worker-writable worktree (no symlink write-through, git paths from the main checkout, no worktree hooks/fsmonitor, no install). The SANDBOX-BLOCKED re-run hint uses the same relative form `ready` prints.

## Deviations
- None from the ticket's scope. One known gap reported by the builder: the adopt path (a worker session adopting an already-prepared worktree) ignores `copyProjectConfig`'s refusal result; adopt is not the prepare path the ticket names, so it was left as is. Flag if you want it covered.
- A re-pointed `<wt>/.git` reports NOT ready and suggests `git worktree repair` (the ticket says "refused"; this is that refusal, with a hint).

## Decisions
- Admin folder found from the main checkout: `git rev-parse --git-common-dir` there, then the single `worktrees/*` entry whose `gitdir` back-pointer names this worktree and whose `commondir` resolves to the same common folder (same idea as 218's advance-branch helper).
- Worktree git calls: `git --git-dir=<admin> --work-tree=<wt> -c core.hooksPath=/dev/null -c core.fsmonitor=false`; git location env vars stripped, `GIT_CONFIG_*` kept so the Docker launcher still works.
- No-follow helpers (O_NOFOLLOW writes, per-component link checks for mkdir/copy/remove/symlink) live in `worktree-footprint.ts`, exported through the session lib to the hand-written script. Links prepare itself placed earlier are accepted on a re-run.
- Extra-folders provisioning is covered by the same refusal (not deferred).
- Plugin patch bump 0.16.72 → 0.16.73.

## Touches
- plugins/maestro/scripts/maestro-sandbox-allow.cjs (new exclusion entry)
- plugins/maestro/scripts/maestro-task-status.cjs (worktreeAdminFor, worktreeGitRunner, worktreeGrantFor/writeWorktreeGrant, finishPrepare, prepareRerunCommand)
- apps/maestro/src/core/worktree-footprint.ts, apps/maestro/src/core/plugin-entries/maestro-session.ts
- plugins/maestro/scripts/lib/maestro-session.cjs, maestro-epic.cjs (regenerated)
- plugins/maestro/.claude-plugin/plugin.json
- apps/maestro/test/core/sandbox-allow-script.test.ts, worker-worktree-310.test.ts (new)
- Docs (manager skill 4.0, install sandbox reference, template, concept skills) come in the @scribe step.

## Sibling impact
- plugin.json version: shared with 234, 300, 304 — whoever merges second takes the next patch.
- maestro-manager SKILL.md 4.0 also edited by 304 (docs step, later).
- `.claude/scripts` mirrors stale until the user runs `! pnpm refresh:runtime` (parity test fails only on that until then).

## Questions
- Is leaving the adopt path's `copyProjectConfig` refusal unhandled acceptable for this ticket, or should it be in scope?

## Verified
Uncommitted work in /home/superadmin/gits/maestro-task-310 on top of 51694589. `just typecheck` pass; 16 affected test files pass (325 passed, 3 skipped); parity.test.ts 2 failures, only the stale `.claude/scripts` mirrors pending `! pnpm refresh:runtime`. Full verification left to the landing.
