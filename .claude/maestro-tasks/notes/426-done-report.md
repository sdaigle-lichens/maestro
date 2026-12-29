outcome: task 426 done, all plan steps finished (backend, manager review on-track m001, cold review x2, test x3, reviewer x2, scribe).
commit: none yet, work is uncommitted in /Users/samuel-d/Documents/gits/maestro-task-426 on branch task-426, base 5c90a4b84716fc22c5540a0c605d98faecf4dc64.
ran on it: just typecheck, lint, check all pass; vitest on 18 affected files 489/489.
full verification left to the landing.
after host refresh: parity.test.ts + 9 affected files 365/365, just typecheck ok.
sizes: orchestrator template 13869→13868 (@test measured HEAD as 13900); agent note in the main checkout 1406→561 chars (704 for scribe). Plugin 0.16.177; PINNED_COMMANDS_MIN_VERSION 0.16.177.
host test line (sandbox-skipped tests): ! TMPDIR=$(getconf DARWIN_USER_TEMP_DIR 2>/dev/null || echo /tmp) env -u SANDBOX_RUNTIME pnpm --filter maestro exec vitest run --project unit test/core/advance-branch-218.test.ts test/core/docker-set-aside-388.test.ts test/core/herdr-events-363.test.ts test/core/pinned-image-prune-339.test.ts test/core/pinned-tools-339.test.ts test/core/user-settings-hidden-309.test.ts
findings: fix loops were sub-folder-of-a-repo misread as started-inside-worktree (fixed in registeredWorktreeHere) and a stale agent-note test pin.
untested: freeform blocked-commit ! line, real sandbox-denied git worktree add.
follow-up: bindSessionToWorktree copyDir follows symlinks by path (older, now more reachable; cold review).
docs: task-claims.md, maestro-architecture session-state.md updated; no old-rule text found elsewhere.
stray: the manager brief .claude/maestro-tasks/426-every-maestro-run-works-in-its-own-worktree-and-the-printed-worktree-command-names-its-session.review.md is untracked in the worktree and should not land.
symlink finding: follow-up per manager answer q001, not changed here.
commit: one commit on task-426 of the 21 modified tracked files (git status --short), message "feat(maestro): every Maestro run works in its own worktree; printed worktree command names its session (task 426)"; the .review.md brief stays out.
host-run-change: touches .claude/skills/** (maestro/SKILL.md, task-queue, maestro-architecture docs) and plugin source.
