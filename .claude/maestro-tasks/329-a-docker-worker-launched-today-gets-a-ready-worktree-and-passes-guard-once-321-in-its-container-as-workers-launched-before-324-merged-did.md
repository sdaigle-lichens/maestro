# A Docker worker launched today gets a ready worktree and passes guard-once-321 in its container, as workers launched before 324 merged did

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Since task 324 merged (f978bcac), every new Docker worker's launch prints that its task worktree is NOT ready because apps/maestro/.claude/maestro_sessions/.gitignore "is a symlink", writes no commit grant, says "Do not launch the worker", and then starts the worker anyway. On the host that path is a plain 0-byte file (seen in the worktrees of 326 and 328). Inside worker 326's container, 4 tests of apps/maestro/test/core/guard-once-321.test.ts fail (approval-guard denials that did not happen: the cases at lines 169, 201, 231 and 253, each 'expected false to be true'), on the unchanged base 0e28f7ea with all of 326's changes stashed. The same file passes 11/11 on the host on main, and passed in worker 325's container, which was launched before 324 merged and never printed the warning. Whether the two problems share one cause is assumed, unverified. Find the cause of each, fix it in the source (the launcher, the worktree prepare step and whatever the tests depend on), and make the launcher stop before starting a worker whose prepare reported NOT ready, as the message already promises. This includes code, tests for the fixed behaviour, messages in source code if they change, the rebuilt plugin libs and a patch bump of the plugin version. A refresh of the .claude/scripts mirrors is handed to the user as one command.

## Acceptance criteria

- [ ] A Docker worker launched from current main gets a ready worktree: no false 'is a symlink' report for a plain file, and its commit grant is written.
- [ ] When the prepare step does report NOT ready, the launcher does not start the worker and says why (no install, no container).
- [ ] apps/maestro/test/core/guard-once-321.test.ts passes inside a freshly launched Docker worker, and still passes on the host.
- [ ] The cause of each problem is named in the done report, with the commit that introduced it if one did.
- [ ] A test covers the prepare step's link check on a plain file in a fresh worktree.
- [ ] Plugin libs rebuilt, plugin.json patch bump, the mirror refresh handed to the user as one `!` command, parity test green; full verification green at the landing.

## Touched surfaces

- apps/maestro/src/core (worker launcher, worktree prepare, possibly the guard test setup)
- apps/maestro/test/core/guard-once-321.test.ts and new tests
- plugins/maestro/scripts/lib/*.cjs (generated) and .claude/scripts mirrors
- plugins/maestro/.claude-plugin/plugin.json (shared version file)
- parallel OK with 326 and 328: merge this before 326's merge turn; whichever merges later brings main in, rebuilds the libs, re-bumps the patch and runs parity

## Blocked by

None — can start immediately
