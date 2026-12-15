# The full unit suite is green on a macOS host, and the Docker worker launcher accepts a repository reached through a symlinked path

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

On main (32557f82) the maestro app's unit suite is red on the user's macOS host in 7 files under apps/maestro/test/core: worker-runtime-cli, worker-herdr-relay-217, resume-launcher-pane-238, worker-worktree-310, worker-worktree-222, advance-branch-218, context-budget-300. The user's direct vitest run of the first six, without any verify wrapper, failed the same way (32 failed, 118 passed). This is a code and test change.

Step 1 is diagnosis: run each file on macOS, capture the failure messages, and name the cause per file in the done report. Do not assume a cause. Known leads, to verify rather than trust:

(a) The launcher's check of the task worktree's git admin folder compares the worktree's gitdir parent with <repo>/.git/worktrees as plain strings. On macOS git records the resolved /private/tmp path while the launcher uses /tmp, so the launcher refuses with "could not create the task worktree ... (exit 0)" (seen in .claude/logs/verify-20261215T172128.log for the 238 tests). This likely explains the launcher exiting 1 in worker-runtime-cli, worker-herdr-relay-217 and resume-launcher-pane-238, and would break a real Docker launch from any checkout reached through a symlink. If confirmed, fix it in the product code (compare resolved paths, keeping every existing check that an entry pointed at a sibling worktree fails), never by resolving the tests' temp folders. The check lives in the plugin-entries source, so the generated plugin lib, its .claude/scripts mirror and the plugin version change too; the hand-written launcher script may be touched if the root is resolved there.

(b) Two worker-worktree-310 tests assert a guarantee the code documents as Linux-only (no /proc/self/fd on macOS, an accepted limit recorded in the guard-design skill). Gate them to Linux like their neighbouring tests. Never change the guard's behaviour without asking the user.

(c) worker-worktree-222, advance-branch-218 and context-budget-300 have no known cause yet (300 passes when run alone).

Out of scope: the two failures that appear only when verify runs inside the sandboxed session (epic-doorbell-246-qa, and run-script's maestro-sandbox-allow), recorded in the epic's post-mortem under the topic "verify inside host-worker sandbox".

Precondition: this task runs as a host worker on macOS. A Linux or Docker worker cannot reproduce these failures and must not report them fixed.

## Acceptance criteria

- [ ] The done report names the cause of each of the 7 files' failures on macOS.
- [ ] A Docker worker launch succeeds when the repository root is given through a symlinked path, proven by a test that creates its own symlink to the repository root and launches through it, so it fails before the fix on every platform; an admin-folder entry pointed at a sibling worktree is still refused.
- [ ] No test is deleted or weakened; a test is gated to a platform only where the code documents a deliberate platform limit, named in the test.
- [ ] At the landing, `just verify` is green on the macOS host, run unsandboxed by the user, with the user's output quoted in the done report.
- [ ] The done report lists the Linux run (the user's Ubuntu machine, or CI after the push) as a pending host check for the user, not as a worker result.

## Touched surfaces

- apps/maestro/src/core/worker-runtime.ts
- plugins/maestro/scripts/lib/maestro-worker-runtime.cjs (generated) and its .claude/scripts mirror
- plugins/maestro/scripts/maestro-worker-runtime.cjs and its .claude/scripts mirror (possibly)
- plugins/maestro/.claude-plugin/plugin.json (version)
- the 7 test files under apps/maestro/test/core
- parallel OK with 289 and 316: merge order 289, 316, then this; this task brings main in during its merge turn, rebuilds the libs and mirrors (pnpm refresh:runtime) and runs the parity test

## Blocked by

None — can start immediately
