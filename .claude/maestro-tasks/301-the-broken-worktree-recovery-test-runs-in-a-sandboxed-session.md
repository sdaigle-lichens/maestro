# The broken-worktree recovery test runs in a sandboxed session

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Follow-up from task 253's report. The task-281 test for rebuilding a task worktree whose git admin directory is gone (apps/maestro/test/core/worktree-broken-registration-281.test.ts) runs the exact recovery commands Maestro prints, and those commands save the uncommitted work under a fixed `/tmp/maestro-recover-<branch>` folder. A sandboxed session can write only under its TMPDIR, so the test fails in every sandboxed session (`mkdir: Read-only file system`), which makes every sandboxed full run red. The fixed folder is built in the production function that produces the recovery commands (recoveryCommands in the core worktree module, verified), not in the test, and that function is bundled into the generated plugin libs maestro-session.cjs and maestro-epic.cjs. Let the caller choose the folder that holds the recovery files, keeping today's `/tmp/maestro-recover-<branch>` as the default so the commands printed for the user (who runs them outside the sandbox) do not change. The test passes a folder under its own temporary directory and cleans it up, and still proves everything it proves today (work restored, untracked and binary files kept, branch and registration repaired). This is a code change in the app's core plus the test, then a rebuild of the generated plugin libs and their .claude/scripts mirrors, and a patch bump of the maestro plugin version because a plugin lib changes.

## Acceptance criteria

- [ ] The recovery commands printed for a broken worktree are unchanged by default (still `/tmp/maestro-recover-<branch>`), covered by a test
- [ ] The 281 test writes its recovery files only under its own temporary directory and passes inside a sandboxed session, with every assertion it has today kept
- [ ] The generated plugin libs and their .claude/scripts mirrors are rebuilt and the parity test passes
- [ ] The maestro plugin's patch version is bumped
- [ ] The full suite is green

## Touched surfaces

- apps/maestro/src/core/worktree.ts (recoveryCommands)
- apps/maestro/test/core/worktree-broken-registration-281.test.ts
- plugins/maestro/scripts/lib/maestro-session.cjs and maestro-epic.cjs (generated) and their .claude/scripts/lib mirrors
- plugins/maestro/.claude-plugin/plugin.json (version; this worker bumps patch, a later merger takes the next patch)

## Blocked by

None — can start immediately
