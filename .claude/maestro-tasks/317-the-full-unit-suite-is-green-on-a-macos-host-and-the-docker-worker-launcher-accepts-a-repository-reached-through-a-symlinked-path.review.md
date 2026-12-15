# 317 — manager review (direction brief, round 1)

## Goal

Make the maestro unit suite green on the macOS host in the 7 named files, with a verified cause per file, and make the Docker worker launcher accept a repository root reached through a symlink, without weakening any test.

## Deviations

- One extra product file beyond the ticket's touched surfaces: `apps/maestro/src/core/worktree-footprint.ts` (and therefore the regenerated `maestro-session.cjs` lib and its mirror). The cause of 222 was in product code there, not in the test.
- `worktree-admin-281.test.ts` gained unit tests for the resolved-path check (not one of the 7 files; added coverage only).
- `.claude/maestro.json` `runtimeVersion` 0.16.89 → 0.16.90, written by `refresh:runtime`.

## Decisions

- Cause per file (all verified, 222/218/300 on the unsandboxed host):
  - worker-runtime-cli, worker-herdr-relay-217, resume-launcher-pane-238: lead (a). `worktreeAdminDir` compared git's resolved admin path with the unresolved `<repo>/.git/worktrees` as strings. Fixed in product code: it compares resolved paths and returns the entry spelled under the given root. Sibling-entry and foreign-repo entries are still refused.
  - worker-worktree-310: lead (b). Two tests assert the `/proc/self/fd` guarantee, which is a documented Linux-only limit. They are gated to Linux with the limit named in the test. Guard unchanged.
  - context-budget-300: test bug. A fixed 1150-char budget did not allow for the longer macOS TMPDIR in the offload note. The budget is now derived from the note length, plus an assertion that something is still offloaded.
  - worker-worktree-222: product bug. `fs.rmSync` on a symlink to a directory throws EISDIR on the host, so `repointLink` gave up. A new `unlinkEntry` uses `unlink`, which never follows a symlink.
  - advance-branch-218: the same EISDIR, from the test's own cleanup of its planted `.git` symlink. It now uses `fs.unlinkSync`; what the test asserts is unchanged.
- The launcher's root is deliberately not resolved, because that would change every mount path.

## Touches

worker-runtime.ts, worktree-footprint.ts; the generated maestro-worker-runtime.cjs and maestro-session.cjs plus their .claude/scripts mirrors; plugin.json (0.16.90); tests worker-runtime-cli, worktree-admin-281, worker-worktree-310, advance-branch-218, context-budget-300.

## Sibling impact

- Corrected after m065: 317 merges FIRST, before 289 and 316 (EPIC.md merge plan). At its merge turn it brings in main as it is then.
- `worktree-footprint.ts` is shared by worker guard code. The change is the removal primitive only (unlink instead of rmSync for links and files).

## Questions

- Not covered: a worktree created on the host through a symlinked root and then mounted into a container at the symlinked path, where git inside the container would look for the resolved admin path. Out of scope for this ticket, or a follow-up?
- Other `fs.rmSync` calls on plain files in src/core (claims, landing, install) were left as they are. Follow-up or fine?

## Proposed commit (commit stop, on task-317 at 2310abaa)

Files staged by path (18): .claude/maestro.json, .claude/scripts/lib/maestro-session.cjs, .claude/scripts/lib/maestro-worker-runtime.cjs, .claude/skills/guard-design/SKILL.md, .claude/skills/workers-and-landing/SKILL.md, .claude/skills/workers-and-landing/sub-concepts/container.md, apps/maestro/src/core/worker-runtime.ts, apps/maestro/src/core/worktree-footprint.ts, apps/maestro/test/core/{advance-branch-218,context-budget-300,worker-runtime-cli,worker-worktree-310,worktree-admin-281}.test.ts, plugins/maestro/.claude-plugin/plugin.json, plugins/maestro/scripts/lib/maestro-session.cjs, plugins/maestro/scripts/lib/maestro-worker-runtime.cjs, scribe-output/guard-design.ast.json, scribe-output/workers-and-landing.ast.json

Message:

    fix(worker): accept a repository reached through a symlink; macOS suite green (317)

    worktreeAdminDir compares resolved paths (git records /private/tmp, the
    launcher was given /tmp) and still refuses a sibling's or another
    repository's entry. worktree-footprint removes links and files with
    unlink: rmSync threw EISDIR on a symlink to a directory on macOS.
    Tests: symlinked-root launch and admin-dir tests, the 310 swap tests
    gated to Linux (documented /proc/self/fd limit), 218 cleanup uses
    unlinkSync, 300 derives its budget from the note length. Plugin 0.16.90.

    Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

Verified on it (before the commit): typecheck green; 11 affected files green in the sandbox (251 passed, 10 skipped); the host run of 222/218/300/parity green (109 passed, 3 skipped); parity green. Full verification left to the landing (`tested` in the merge turn, then `just verify` run unsandboxed by the user).

## Merge plan (merge stop, task-317 at a24a60fa into main)

Committed as a24a60fa (commit stop approved). Full verification GREEN on it, run unsandboxed by the user on the macOS host and recorded with `tested --base 2310abaa`: `VERIFY PASSED — pnpm verify exited 0`, Test Files 393 passed (393), Tests 8267 passed | 14 expected fail | 20 skipped (8301). Log: /Users/samueldaigle/Documents/gits/maestro/.claude/logs/verify-20261215T212853.log.

merge-plan: BEHIND 0 main, merges clean. Steps:
1. set-aside: the user's local uncommitted change to `.claude/maestro.json` (removes `"manager_channels": true`) goes into stash `maestro-merge-task-317`.
2. merge (SANDBOX-BLOCKED, so it is run by the user as one `!` line): `maestro-task-status.cjs merge` merges with --no-ff, removes the worktree and branch, and records the landing; its verify is skipped as identical to a24a60fa.
3. restore-stash: puts the `.claude/maestro.json` change back. It does not overlap the branch's runtimeVersion line.
Bookkeeping files (epic inbox, state, status.json, review files) are committed by the merge itself.

Pending host check for the user: a Linux run (Ubuntu, or CI after the push).

Status so far: typecheck green; affected files green in the sandbox and on the host (222/218/300/parity, 109 passed, 3 skipped); full verification left to the landing.
