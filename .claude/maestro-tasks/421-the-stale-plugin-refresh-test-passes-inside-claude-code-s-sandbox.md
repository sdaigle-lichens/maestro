# The stale-plugin refresh test passes inside Claude Code's sandbox

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

A test-code change only: no plugin file, no version bump, no source change.

Inside Claude Code's sandbox the full verification is red because of one test: "cause 1: an installed copy lacking one hook" in the refresh-runtime-script test file. Its helper that builds the stale plugin copy copies the whole published plugin folder into the repository's git-ignored node_modules/.cache. The sandbox refuses to write a file named .mcp.json anywhere inside the project, so the copy stops with EPERM. Measured 2026-12-28 on main a2ed7d06: .mcp.json was the only one of 154 files refused; the test fails the same way when its file runs alone, and passes in a Docker worker.

Leave .mcp.json out of that copy, with a short comment saying why. Keep the copy where it is: the comment above the helpers explains that a copy under the temp folder would be refused by the protected-copy check. Do not skip the test in the sandbox and do not weaken any assertion. The test must still run the real installer against a copy that lacks one hook registration. Assumed, to confirm by the test passing: the installer and the hook-delivery check do not need .mcp.json in the installed copy.

## Acceptance criteria

- [ ] The stale plugin copy no longer contains .mcp.json; every other file of the plugin is still copied, and the copy still lives in node_modules/.cache.
- [ ] Every assertion of the "cause 1" test is unchanged, the test is not skipped in any environment, and the count of 22 sandbox skips does not change.
- [ ] The refresh-runtime-script test file passes where the worker runs. If the worker is not inside Claude Code's sandbox, its done report says so and leaves the next criterion to the manager.
- [ ] Host check, by the manager in a sandboxed session: the test file passes, and the full `just verify` is green and ends with SANDBOX SKIPS 22. This closes the open criterion of task 420.

## Touched surfaces

- apps/maestro/test/core/refresh-runtime-script.test.ts (stale plugin copy helper)

## Blocked by

None — can start immediately
