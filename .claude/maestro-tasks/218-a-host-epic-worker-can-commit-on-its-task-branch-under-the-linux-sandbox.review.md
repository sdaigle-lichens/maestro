# Task 218: direction brief (round 1)

## Goal

A host epic worker prepared with `worker-worktree` commits on its own `task-NNN` branch under the Linux bubblewrap sandbox without a hand commit, and still cannot move main, another branch, packed-refs, or its worktree's config.worktree, gitdir or commondir.

## Deviations

- None from the ticket. The root cause was confirmed by a host probe the user ran on Linux (bubblewrap 0.11.1, git 2.53.0), as the hypothesis said:
  - bubblewrap cannot bind a path that does not exist yet, so the `refs/heads/task-NNN.lock` grant is skipped;
  - git creates the lock inside `refs/heads/`, which is read-only;
  - a commit on an existing, new or packed-only task branch fails;
  - `update-ref main` is refused;
  - a commit on a detached HEAD succeeds.
- File-level grants therefore cannot work on Linux.

## Decisions

- Following the manager's direction: a narrow sandbox-excluded helper, `maestro-task-status.cjs advance-branch`.
  - It moves only the worktree's own `refs/heads/task-NNN` to the detached HEAD, fast-forward only, by compare-and-swap `update-ref`. It creates the branch if missing.
  - It then re-attaches HEAD.
  - It takes no arguments. Its identity comes from where the script file sits (`<parent>/<repo>-task-NNN/.claude/scripts/`), not from the current folder or the environment.
  - It refuses other refs, a non-fast-forward, HEAD on another branch, and the main checkout's script.
  - It never commits or runs hooks outside the sandbox (`core.hooksPath=/dev/null`, `GIT_*` variables dropped).
- Exclusion: written by `worker-worktree` into the worktree's own `settings.local.json` as an absolute command path, not into the global `maestro-sandbox-allow` list, where a relative entry could run a planted script.
  - The same grant denies writes to `<wt>/.claude/scripts` (sandbox `denyWrite` plus an `Edit` deny), so the excluded file can't be rewritten.
- Worker sequence:
  1. `git commit` normally.
  2. On the lock error, `git switch --detach` and the same commit, in one call.
  3. `node <wt>/.claude/scripts/maestro-task-status.cjs advance-branch` as its own call.
  This is documented in the orchestrator template and printed by `worker-worktree`.
- The existing ref, lock and reflog grants stay, so macOS (Seatbelt, path rules match not-yet-existing paths) is unchanged. That is reasoned, not run live.
- Plugin version 0.16.50 → 0.16.51 (patch).

## Touches

- plugins/maestro/scripts/maestro-task-status.cjs (worker-worktree grant, new advance-branch command)
- plugins/maestro/templates/maestro/SKILL.md (worker commit sequence)
- plugins/maestro/.claude-plugin/plugin.json
- apps/maestro/test/core/advance-branch-218.test.ts (new; its bubblewrap test skips where nested bwrap is unavailable)
- apps/maestro/test/core/worker-worktree-204.test.ts
- Docs to follow (@scribe): maestro-manager skill, task-queue, maestro-architecture, possibly maestro-install's sandbox reference.

## Sibling impact

- The version, the `.claude/scripts` mirrors and the orchestrator STEPS overlap 216, 217, 213 and 212; whoever merges second rebases and rebuilds. A `pnpm refresh:runtime` on the host is pending.

## Questions

- Not covered on purpose: a rebase inside the sandbox still can't move the branch, because the helper is fast-forward only. Acceptable for this ticket?

## Proposed commit (commit stop, on task-218 at base 67d3155f)

Message:

```
feat(worker): a host epic worker commits on its task branch under the Linux sandbox (218)

Root cause, confirmed by a host bubblewrap probe: bwrap cannot bind the
not-yet-existing refs/heads/task-NNN.lock, and git creates that lock in the
read-only refs/heads/, so every task-branch commit failed under the sandbox.

Add a sandbox-excluded `maestro-task-status.cjs advance-branch` helper that
fast-forwards only the worktree's own task-NNN branch to its detached HEAD
(compare-and-swap update-ref), then re-attaches HEAD. It never reads the
worktree's .git file (admin dir found by its gitdir back-pointer, explicit
--git-dir/--work-tree), takes no arguments, runs no hooks and drops GIT_*.
worker-worktree writes its absolute exclusion plus denyWrite on <wt>/.git and
<wt>/.claude/scripts. The orchestrator template documents the worker sequence.
Plugin 0.16.51.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
```

**Revised (request 2): the user chose to KEEP the three skill edits, so 15 files are staged.** The "NOT staged" note below is superseded:
- .claude/skills/task-queue/sub-concepts/task-claims.md (new section "Linux worker commit: advance-branch (218)")
- .claude/skills/maestro-architecture/SKILL.md ("Things that bite" bullet, worker-launch note)
- .claude/skills/guard-design/SKILL.md (bypass row 6, testing rule for sandbox-excluded helpers)

Message addition: the body also says "Document the helper in the task-queue, maestro-architecture and guard-design skills."

Originally staged, by path (12 files):
- plugins/maestro/scripts/maestro-task-status.cjs, plugins/maestro/templates/maestro/SKILL.md, plugins/maestro/.claude-plugin/plugin.json
- plugins/maestro/skills/maestro-manager/SKILL.md, plugins/maestro/skills/maestro-install/references/sandbox.md
- apps/maestro/test/core/advance-branch-218.test.ts (new), apps/maestro/test/core/worker-worktree-204.test.ts
- refresh:runtime output: .claude/scripts/maestro-task-status.cjs, .claude/skills/maestro/SKILL.md, .claude/maestro.json

NOT staged (the user chose to skip them; the sandbox blocks reverting them, so they stay uncommitted in the worktree): .claude/skills/task-queue/sub-concepts/task-claims.md, .claude/skills/maestro-architecture/SKILL.md, .claude/skills/guard-design/SKILL.md.

Verified: `just verify` 6571 passed, 1 failed (worktree-broken-registration-281, sandbox-only read-only /tmp path; passed on the user's host). Host run: advance-branch-218 + parity 63/63, including the live bubblewrap test.

## Merge plan (merge stop, task-218 at 59a14fbc)

- Merge task-218 (59a14fbc, rebased on main c51b1a9a, 13 files, plugin 0.16.51) into main with `maestro-task-status.cjs merge`: --no-ff, removes the worktree, deletes the branch, then runs verify on the merged result.
- Verified on 59a14fbc: sandbox `just verify` 6571 passed, 1 sandbox-only failure (worktree-broken-registration-281); host run of 281 + parity + advance-branch-218 (live bubblewrap) 67/67. Report r190.
- The merge runs from the main checkout and may need a host `!` command if the sandbox blocks it.
- No push.

## Proposed commit 2 (commit stop, on task-218 at 59a14fbc): rename-escape fix

Supersedes 59a14fbc's design: r191 was withdrawn and 59a14fbc was never merged. A host bwrap probe showed a worker could rename <wt>/.claude, plant a script and have the excluded command run it outside the sandbox.

Message:

```
fix(worker): run advance-branch from the installed plugin, closing a rename escape (218)

A sandboxed worker could rename <wt>/.claude (or any writable ancestor), plant
its own maestro-task-status.cjs at the excluded path and have it run outside
the sandbox. Move the helper to a standalone maestro-advance-branch.cjs run from
the installed plugin as `--task NNN --worktree <realpath wt>`; identity comes
only from that command text. worker-worktree grants the exclusion only when no
worker-writable root (user, project, local and managed settings incl.
managed-settings.d and CLAUDE_CONFIG_DIR, TMPDIR, the worktrees' parent) holds
the helper, else prints "advance-branch NOT granted". The helper writes a fixed
reflog message and identity, re-attaches HEAD through its own O_EXCL lock, and
refuses symlinked or non-regular refs, logs and HEAD. Tests cover the rename
attack under real bubblewrap; docs and developer skills describe the final design.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
```

Staged by path (12 files): plugins/maestro/scripts/maestro-advance-branch.cjs (new), plugins/maestro/scripts/maestro-task-status.cjs, .claude/scripts/maestro-task-status.cjs (refresh:runtime), .claude/skills/maestro/SKILL.md (refresh:runtime), plugins/maestro/templates/maestro/SKILL.md, plugins/maestro/skills/maestro-manager/SKILL.md, plugins/maestro/skills/maestro-install/references/sandbox.md, apps/maestro/test/core/advance-branch-218.test.ts, apps/maestro/test/core/worker-worktree-204.test.ts, .claude/skills/task-queue/sub-concepts/task-claims.md, .claude/skills/maestro-architecture/SKILL.md, .claude/skills/guard-design/SKILL.md. The plugin stays at 0.16.51 (unreleased, the same change).

Verified:
- Sandbox: 87 passed, 2 skipped (bwrap); `just verify` 6580 passed, 1 failed (sandbox-only 281).
- Host: advance-branch-218 29/29 including the bwrap block, plus the user's refresh:runtime.
- @reviewer: SUCCESS after one FAIL loop.
- Accepted untested items: a managed-settings.d drop-in (no seam), and a symlink swap after the checks (on macOS, at most one fixed reflog line).

## Merge plan 2 (merge stop, task-218 at 96d58deb)

- Merge task-218 into main with `maestro-task-status.cjs merge`, using --no-ff. The branch holds two commits on top of main 8e1225e7:
  - d4264447: the feature;
  - 96d58deb: the rename-escape fix.
- 12 + 13 files in all; plugin 0.16.51.
- The merge removes the worktree, deletes the branch, then runs verify on the merged result. No push.
- Verified on 96d58deb:
  - sandbox `just verify` 6580 passed, 1 sandbox-only failure (281);
  - host run of 281, advance-branch-218 (live bwrap) and parity: 77/77.
- Report r193.
- The three uncommitted-skill caveats from r188 no longer apply: both commits include the skills.
