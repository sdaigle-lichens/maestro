# Report r016: 307-one-shared-sha256-helper-and-one-shared-list-shortening-helper-for-the-worktree-notices.md

- Task: 307-one-shared-sha256-helper-and-one-shared-list-shortening-helper-for-the-worktree-notices.md
- Written: 2026-12-14T00:59:47.914Z
- From session: agent-hand-offs-307

# 307 done: one shared sha256 helper and one list-shortening helper

Outcome: done, every acceptance criterion met. Commit e12e6416 on task-307 (rebased onto main f15364aa).

- sha256 exported once from apps/maestro/src/core/shared-stamp.ts (crypto/fs/path only, no node:sqlite); install, handoff-sync, report-sync and stampName import it. No other private copy in src/core.
- worktree-footprint.ts: one private shortenList(items, limit, "inline" | "lines") behind all four notices; output byte-identical, pinned at 20/21, 40/41 and past them in test/core/shared-helpers-307.test.ts (new). Existing tests unchanged.
- Plugin libs rebuilt (maestro-epic, maestro-session, maestro-worker-runtime), .claude/scripts mirrors refreshed by the user's pnpm refresh:runtime, maestro plugin 0.16.69 -> 0.16.70.

Verified: `pnpm verify` (verify_command) run via `tested` on e12e6416 containing f15364aa: exit 0, recorded GREEN. Parity test 44/44. Full verification green on it.

Findings:
- Follow-up candidate: agent-fork-record.ts:155 (hashAgentBody) computes a full-hex sha256 inline; it could import the shared helper. Out of this ticket's scope.
- Containerized-workers 213 could import sha256 from shared-stamp.ts rather than adding its own.
- Worktree runs: @test and @reviewer could not write their main-checkout channel files (classifier denial); orchestrator wrote them as documented. The scribe's skills stamp hit EROFS on .claude/skills in the worktree; it applied the stamp lines with Edit.

Post-mortem: none (clean session).

Suggested ticket changes: none. Merge order with 213 / 300 / 304 as planned: whoever merges second rebases and takes the next patch.
