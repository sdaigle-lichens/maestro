# Merge approval request: task 432

Merge task-432 at 3cdb1dd82a34f9d869e1a70db4b51d5ce3336752 into the default branch.

## What's in it
- dfea63da: task 432. The secret scan moves into the plugin, behind a new `secret_scan` setting; install, update and uninstall in both the terminal and the app; tests and docs.
- 3cdb1dd8: merge of the handed main commit d38cc8bc (task 429). It conflicted only on version stamps (plugin.json, .claude/maestro.json runtimeVersion, .claude/agent-forks.json), all kept at 0.16.182, the next patch above main's 0.16.181. `just plugin-libs` after the merge changed nothing.

## Verified
- `tested --base d38cc8bc`: `pnpm verify` on 3cdb1dd8: VERIFY PASSED, recorded GREEN. Log: /Users/samuel-d/Documents/gits/maestro/.claude/logs/verify-20261229T140358.log
- full verification green on it

## Sandbox-skipped tests
The branch changes a covered path: apps/maestro/src/core/protected-plugin.ts. The container's run printed no `SANDBOX SKIPS` line (TMPDIR and SANDBOX_RUNTIME unset), so the 22 sandbox-skipped tests ran in it. The rule's line, not run on the host:

    ! TMPDIR=$(getconf DARWIN_USER_TEMP_DIR 2>/dev/null || echo /tmp) env -u SANDBOX_RUNTIME pnpm --filter maestro exec vitest run --project unit test/core/advance-branch-218.test.ts test/core/docker-set-aside-388.test.ts test/core/herdr-events-363.test.ts test/core/pinned-image-prune-339.test.ts test/core/pinned-tools-339.test.ts test/core/user-settings-hidden-309.test.ts

## Needs the user's recorded answer
Host-run files change: .claude/maestro.json, .claude/agent-forks.json, .claude/scripts mirrors, .claude/skills, .claude/rules (host-run-change).

## Untested
- the uninstall/purge dialogs, not run in a window
- the versioned-source skip branch, the first scan's "could not run" wording, the verify CI failure on a missing base

## After the merge
Update the plugin, /reload-plugins, then run the Maestro update here once (secret_scan is unset, so it asks).
