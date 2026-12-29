# Merge request: task 420, task-420 into main

Branch tip 833b0b1e3794458ffb851e1fbffa921dd69f7dc2 (merge of main 68a2ec9b into 3217a5ce, clean, no conflicts).

Full verification: `pnpm verify` exited 0 on 833b0b1e3794, recorded GREEN by `tested --base 68a2ec9b` (log: /Users/samuel-d/Documents/gits/maestro/.claude/logs/verify-20261228T132641.log). full verification green on it. Run in the Docker worker, so no sandbox skips applied.

Before the merge question: this branch changes plugins/maestro/scripts/maestro-task-status.cjs, a path listed in .claude/rules/sandbox-skipped-tests.md. The user runs this line once on the host (from the worktree):

    ! cd /Users/samuel-d/Documents/gits/maestro-task-420 && TMPDIR=$(getconf DARWIN_USER_TEMP_DIR 2>/dev/null || echo /tmp) env -u SANDBOX_RUNTIME pnpm --filter maestro exec vitest run --project unit test/core/advance-branch-218.test.ts test/core/docker-set-aside-388.test.ts test/core/herdr-events-363.test.ts test/core/pinned-image-prune-339.test.ts test/core/pinned-tools-339.test.ts test/core/user-settings-hidden-309.test.ts

Expected: green, no "SANDBOX SKIPS" line.

Host-run files changed (need the user's answer): .claude/scripts/**, .claude/skills/**, .claude/rules/sandbox-skipped-tests.md, .claude/maestro.json (version stamp), plugin source under plugins/maestro/.

Version rule: plugins/maestro/.claude-plugin/plugin.json bumped one patch, 0.16.173 -> 0.16.174 (main at 68a2ec9b is still 0.16.173).
