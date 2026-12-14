# Report r020: 308-agent-fork-body-hashing-uses-the-shared-sha256-helper.md

- Task: 308-agent-fork-body-hashing-uses-the-shared-sha256-helper.md
- Written: 2026-12-14T01:36:20.998Z
- From session: agent-hand-offs-308

# 308 done report — agent-fork body hashing uses the shared sha256 helper

## Outcome
Done. All acceptance criteria met.

## Commit
fc3aa581 on task-308 (rebased onto main 95587cf9). Commits: 43b1dd73 (the change), fc3aa581 (skill restamp after rebase).

## Verification
`pnpm verify` (verify_command) run on fc3aa581 via `maestro-task-status.cjs tested --base 95587cf9`: VERIFY PASSED, recorded GREEN. full verification green on it. Log: .claude/logs/verify-20261214T013607.log. Earlier: agent-fork.test.ts 33/33, parity.test.ts 44/44, typecheck green.

## What changed
- apps/maestro/src/core/agent-fork-record.ts: hashAgentBody = sha256(bodyForHashing(contents)) via shared-stamp.ts; node:crypto import removed.
- apps/maestro/src/core/shared-stamp.ts: ONE-LINE COMMENT CHANGE (not in the round-1 brief's Touches): the `307` header now names hashAgentBody / `308` as a sha256 user. Requested by @scribe, made by @backend, confirmed comment-only by @test; no generated-lib change.
- apps/maestro/test/core/agent-fork.test.ts: pinned digest for a known input (135731e3…d8df93, taken from the pre-change code) plus empty, no-frontmatter, multibyte and nameless-frontmatter pins.
- plugins/maestro/scripts/lib/maestro-agent-{fork,sync}.cjs rebuilt; .claude/scripts mirror refreshed (user ran refresh:runtime); .claude/maestro.json runtimeVersion 0.16.71.
- plugins/maestro/.claude-plugin/plugin.json 0.16.70 → 0.16.71 (main still 0.16.70 after rebase).
- Concept skills task-queue, agent-fork-sync, plugin-libs-parity list the new caller; scribe-output ASTs regenerated.

## Findings
- Rebase conflict only on generated scribe-output/agent-fork-sync.ast.json; resolved with `code-graph extract agent-fork-sync`.
- main's 95587cf9 had also stamped agent-fork-sync 2.2; restamped to 2.3 (approved r019).

## Post-mortem
Recorded p019 (backend HANDOFF label drift / missing payload), p020 (nested apps/maestro skills unloadable), p021 (comment-only scribe→backend loop).

## Suggested ticket changes
None.
