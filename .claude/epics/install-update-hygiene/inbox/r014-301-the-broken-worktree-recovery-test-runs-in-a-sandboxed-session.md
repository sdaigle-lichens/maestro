# Report r014: 301-the-broken-worktree-recovery-test-runs-in-a-sandboxed-session.md

- Task: 301-the-broken-worktree-recovery-test-runs-in-a-sandboxed-session.md
- Written: 2026-12-13T13:35:42.909Z
- From session: install-update-hygiene-301

Outcome: task 301 done, committed on task-301 as 5c65b34c (rebased onto main 5c8fa13e); not merged yet.

Commit 5c65b34c: `pnpm verify` (verify_command) exited 0, recorded with `tested --base 5c8fa13e`. Full verification green on it. Also run on it: parity test + 281 test 51/51, `just typecheck` passed.

What changed: `recoveryCommands` (apps/maestro/src/core/worktree.ts) takes an optional recovery folder, default `/tmp/maestro-recover-<branch>`, so printed commands are unchanged (pinned by a new test). The 281 test saves recovery files under its own temp dir and passes in a sandboxed session with every prior assertion kept; a new test covers a folder with an apostrophe and space. Plugin libs and .claude/scripts mirrors rebuilt; parity green. task-queue concept skill documents the new parameter.

Findings:
- Version: main had moved to 0.16.65 during the run, so the rebase resolution set plugin.json and maestro.json runtimeVersion to 0.16.66 (approved by the user in this session). scribe-output/task-queue.ast.json took main's copy and was regenerated with code-graph extract/apply.
- Reviewer nit (not fixed): `const tmp = recoverDir;` is a leftover alias in recoveryCommands.

Post-mortem items recorded: p005 (test agent's unroutable HANDOFF and wrong channel), p006 (unknown injected skill fast-test-suite), p007 (sandbox config.lock placeholder blocked the worktree check), p008 (skills stamp blocked by the sandbox on .claude/skills).

Suggested ticket changes: none.
