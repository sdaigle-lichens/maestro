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

## Proposed commit (landing step 2, on base 51694589)
Stages the 23 task files by name (the code, tests, generated lib, plugin.json, plugin docs, concept skills and scribe-output). Nothing else.

```
feat(maestro): sandboxed manager prepares a host worker's worktree itself (310)

Exclude exactly `node .claude/scripts/maestro-task-status.cjs worker-worktree *`
from the sandbox and make prepare safe to run unsandboxed: fd-pinned no-follow
writes, copies and removals; unplaced links reported NOT ready; grant git paths
from the main checkout; worktree git with hooks and fsmonitor off; no install.
SANDBOX-BLOCKED prints the relative re-run form. Docs: manager step 4.0, the
sandbox reference, concept skills and guard-design.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

Afterwards: rebase onto main (0.16.74), set plugin.json to 0.16.75, rebuild the libs, `! pnpm --dir /home/superadmin/gits/maestro-task-310 refresh:runtime`, parity and affected tests, then a second commit stop for those changes.

Verified so far: the reviewer's round 3 run (19 files, 367 passed, 3 skipped), typecheck passed, the doc-pin tests (14 files, 287 passed). Full verification left to the landing.

## Proposed commit 2 (landing step 5, on dd1a0cd5, rebased onto main 8218f051)
Rebase conflicts resolved with the user's yes: plugin.json 0.16.75, maestro-architecture skill 2.6 (main's stamp kept), the two scribe-output files re-extracted. `just plugin-libs` changed nothing. The user ran `pnpm refresh:runtime`, which changed exactly three files, staged by name:
- .claude/maestro.json (runtimeVersion 0.16.73 -> 0.16.75)
- .claude/scripts/lib/maestro-session.cjs (mirror)
- .claude/scripts/maestro-task-status.cjs (mirror)

```
chore(maestro): refresh runtime mirrors for 0.16.75 (310)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

Verified on dd1a0cd5 plus these files: `just typecheck` ok; parity.test.ts 44/44; 9 affected test files 187 passed. Full verification left to the landing (`tested` after this commit).

## Proposed merge (landing step 9)
Merge task-310 (fbab748d, 2 commits on main 8218f051, BEHIND 0, merges clean) into main with `--no-ff`.

Verified: `tested --base 8218f051` ran `pnpm verify` on fbab748d: VERIFY PASSED, recorded GREEN (log .claude/logs/verify-20261214T155208.log). Full verification green on it; the merge skips its own run when the merged code is identical.

Merge plan (`merge-plan`, READY):
- STEP 1 merge (SANDBOX-BLOCKED, run by the user with `!`): `CLAUDE_PROJECT_DIR='/home/superadmin/gits/maestro' node '/home/superadmin/gits/maestro/.claude/scripts/maestro-task-status.cjs' merge 310-...md`
- No local changes to restore, set aside or stash.
- BOOKKEEPING the merge commits by itself: status.json, the 310/285/286 review files, epic inbox/state/post-mortem files for host-workers, worker-services and containerized-workers.

The branch changes host-run files (`.claude/scripts/**`, `.claude/skills/**`, `.claude/maestro.json`, and plugin source run from the checkout).
