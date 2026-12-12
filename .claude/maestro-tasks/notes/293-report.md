# Done: 293 a host worker's commit takes 218's fallback on the error Claude Code's sandbox really gives

Outcome: done in the main checkout, unclaimed at the user's request, and committed on `task-293-commit-fallback` to merge into the local `main`. The separate `task-293` worktree belongs to another session and was not touched. Plugin 0.16.58.

## Round 3 result this relies on
Probe 291 round 3, section S2 (live Claude Code session, Linux, plugin 0.16.52), read before any change:
- Plain commit: `fatal: couldn't set 'refs/heads/task-991'`.
- Rename over the bound ref: `Device or resource busy`.
- Detached commit, then the helper: worked, and main did not move.

## What changed
1. The trigger is a general rule, "the commit fails because the branch ref cannot be updated", with both known errors as examples: orchestrator template and rendered copy, manager skill, prepare message, `sandbox.md`, `task-claims.md`, `maestro-architecture`. The script comments explain both causes.
2. The commit grant is unchanged: the ref entry, all denies and the helper's `excludedCommands` entry stay. That a plain commit works on Linux without the ref entry was not tested.
3. `advance-branch-218.test.ts` has a new bubblewrap case: main's `.git` writable, the task ref its own bind. It reproduces the probe's error and the fallback moves `task-001`. The old layout's case is kept.

## Verified
- `advance-branch-218.test.ts`: 30 of 30 passed in the agent's session (the 3 bubblewrap cases listed as passed) and 30 of 30 in the user's host run, none skipped. Both runs were on the uncommitted changes: the Manager direction wants it on the commit to merge, so re-run if those files change before then.
- After `pnpm refresh:runtime`: parity and `worker-worktree-204` tests, 60 of 60.
- Typecheck passed before the refresh.
- Not run: the full `just verify`, left for the landing.

## Still open
- A live host commit by a real worker is still to be confirmed on the next host worker.
- A rebase inside the sandbox still cannot move the branch (the helper is fast-forward only).
