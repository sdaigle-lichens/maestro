# Report r002: 429-copying-a-session-s-state-into-or-out-of-its-worktree-never-follows-a-symlink.md

- Task: 429-copying-a-session-s-state-into-or-out-of-its-worktree-never-follows-a-symlink.md
- Written: 2026-12-29T02:59:14.594Z
- From session: task-429

Outcome: done
Commit: 94ec062a8a6fcf755fd5238a9af27571719a3636 on task-429 (over 507d852e; main not merged in, per manager)
Ran on this tree before the commit (same content): parity, avatar-parity, hook-registration-parity, worktree-merge, worktree-isolation, worktree-state-links-429: 6 files, 195/195 pass after the host refresh:runtime. Earlier: typecheck, just check and just lint pass; 189 affected files: 5416 pass, and the only 3 failures were stale mirrors, now fixed. Sandbox-skipped tests on the host against the worktree (user): 6 files, 144 pass, 3 skipped.
full verification left to the landing
Findings:
- Copy-back commands: merge, docker-merge (through merge's code, dockerMergeForm), mark-merged. switch-back and finish-worker copy no state.
- The worker runtime's copyDir copies links as links, so no content leaks; not changed.
- Cold review round 1 FAIL (main's session folder cleared before the main-side link check); fixed, round 2 SUCCESS. Reviewer SUCCESS.
- 21 new tests; 17 fail on base 507d852e, 2 pass, 1 FIFO case hangs on base (skipped there).
- Untested, judged non-blocking by the reviewer: bindStartedInWorktree with a link; freeform run in an adopted worktree combined in one test.
- Docs: task-claims.md (Session state copies section), unsandboxed-writes.md row 46 with five accepted limits, guard-design SKILL.md.
- plugin.json 0.16.180 clashes with 430 (merged, d25abcc1): settle the version and generated libs in the merge turn. The commit includes .claude/agent-forks.json and .claude/maestro.json, version-only changes from the refresh.
- Commit printed: "Unable to create .../maestro/.git/packed-refs.lock: Read-only file system" (git's own maintenance on the read-only main .git); the task-429 ref is correct.
Post-mortem: p001, p002, p003 recorded.
Suggested ticket changes: follow-up for the two untested cases above.
